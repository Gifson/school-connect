import { Types } from "mongoose";
import { ParentStudent, SchoolClass, TeacherClass, User } from "../models.js";
import * as userRepository from "../repositories/user.repository.js";
import type { AccountStatus, RegistrationRole } from "../types/rbac.js";
import { ApiError } from "../utils/ApiError.js";
import { recordAdminAction } from "./audit.service.js";

const assignedRoles: readonly RegistrationRole[] = ["student", "teacher", "parent"];
const statuses: readonly AccountStatus[] = ["active", "suspended"];

export function getApprovedRegistrationRole(value: unknown): RegistrationRole {
  if (typeof value !== "string" || !assignedRoles.includes(value as RegistrationRole)) {
    throw new ApiError(400, "Registration requested an invalid account role.");
  }
  return value as RegistrationRole;
}

export async function assignRole(userId: string, value: unknown, actorUid: string, actorId?: string) {
  if (!Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID.");
  if (typeof value !== "string" || !assignedRoles.includes(value as RegistrationRole)) {
    throw new ApiError(400, "Only student, teacher, and parent roles can be assigned through this endpoint.");
  }
  const target = await userRepository.findById(userId);
  if (!target) throw new ApiError(404, "User not found.");
  if (target.role === "admin") throw new ApiError(403, "Administrator roles must be managed out of band.");
  if (target.firebaseUid === actorUid) throw new ApiError(403, "Administrators cannot change their own role.");
  if (target.status !== "active" && target.status !== "suspended") {
    throw new ApiError(400, "Pending or rejected registrations must use the approval workflow.");
  }
  const nextRole = value as RegistrationRole;
  const session = await User.db.startSession();
  try {
    await session.withTransaction(async () => {
      if (nextRole !== "student") {
        const linkedParentIds = await ParentStudent.find({ studentId: target._id }).distinct("parentId").session(session);
        await User.updateMany({ _id: { $in: linkedParentIds } }, { $pull: { linkedChildren: target._id } }, { session });
        await ParentStudent.deleteMany({ studentId: target._id }, { session });
        await SchoolClass.updateMany({ studentIds: target._id }, { $pull: { studentIds: target._id } }, { session });
        await User.updateOne({ _id: target._id }, { $unset: { classId: 1 } }, { session });
      }
      if (nextRole !== "parent") {
        await ParentStudent.deleteMany({ parentId: target._id }, { session });
        await User.updateOne({ _id: target._id }, { $set: { linkedChildren: [] } }, { session });
      }
      if (nextRole !== "teacher") {
        await TeacherClass.deleteMany({ teacherId: target._id }, { session });
        await SchoolClass.updateMany({ teacherIds: target._id }, { $pull: { teacherIds: target._id } }, { session });
      }
      await User.updateOne(
        { _id: target._id },
        { $set: { role: nextRole, requestedRole: nextRole } },
        { session, runValidators: true }
      );
    });
  } finally {
    await session.endSession();
  }
  const updated = await userRepository.findById(userId);
  if (!updated) throw new ApiError(404, "User not found.");
  if (actorId) await recordAdminAction(actorId, "user.role_changed", userId, { from: target.role, to: nextRole });
  return updated.toObject();
}

export async function changeAccountStatus(userId: string, value: unknown, actorUid: string, actorId?: string) {
  if (!Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID.");
  if (typeof value !== "string" || !statuses.includes(value as AccountStatus)) {
    throw new ApiError(400, "Status must be active or suspended.");
  }
  const target = await userRepository.findById(userId);
  if (!target) throw new ApiError(404, "User not found.");
  if (target.firebaseUid === actorUid) throw new ApiError(403, "Administrators cannot change their own account status.");
  if ((value === "suspended" && target.status !== "active") ||
      (value === "active" && target.status !== "suspended")) {
    throw new ApiError(400, "Only active accounts can be suspended and suspended accounts can be reactivated.");
  }
  const updated = await userRepository.updateStatus(userId, value as AccountStatus);
  if (!updated) throw new ApiError(404, "User not found.");
  if (actorId) await recordAdminAction(actorId, `user.${value}`, userId, { from: target.status, to: value });
  return updated.toObject();
}

export async function linkParentChildren(
  parentId: string,
  childIds: unknown,
  actorId?: string,
  relationshipValue: unknown = "parent"
) {
  if (!Types.ObjectId.isValid(parentId)) throw new ApiError(400, "Invalid parent ID.");
  if (!Array.isArray(childIds) || childIds.length > 100 ||
      childIds.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id))) {
    throw new ApiError(400, "A list of valid student IDs is required.");
  }
  if (typeof relationshipValue !== "string" || !relationshipValue.trim() || relationshipValue.length > 40) {
    throw new ApiError(400, "A valid parent-student relationship is required.");
  }
  const parent = await User.findOne({
    _id: parentId,
    $or: [{ role: "parent" }, { role: "student", requestedRole: "parent" }],
    status: { $in: ["active", "pending"] }
  });
  if (!parent) throw new ApiError(404, "Parent profile not found.");
  const uniqueIds = [...new Set(childIds as string[])];
  const students = await User.find({ _id: { $in: uniqueIds }, role: "student", status: "active", isActive: true }).select("_id");
  if (students.length !== uniqueIds.length) throw new ApiError(400, "Only active student profiles can be linked.");
  const verifiedAt = new Date();
  const session = await User.db.startSession();
  try {
    await session.withTransaction(async () => {
      if (students.length) {
        await ParentStudent.bulkWrite(students.map((student) => ({
          updateOne: {
            filter: { parentId: parent._id, studentId: student._id },
            update: {
              $set: {
                relationship: relationshipValue.trim(),
                status: "active",
                ...(actorId ? { verifiedBy: new Types.ObjectId(actorId), verifiedAt } : {})
              },
              $setOnInsert: { parentId: parent._id, studentId: student._id }
            },
            upsert: true
          }
        })), { session });
      }
      await User.updateOne(
        { _id: parent._id },
        { $addToSet: { linkedChildren: { $each: students.map((student) => student._id) } } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
  if (actorId) await recordAdminAction(actorId, "parent.students_linked", parentId, {
    studentIds: students.map((student) => student._id.toString()),
    relationship: relationshipValue.trim()
  });
  const updatedParent = await User.findById(parent._id);
  if (!updatedParent) throw new ApiError(404, "Parent profile not found.");
  return updatedParent.toObject();
}

export async function assignTeacherClasses(teacherId: string, classIds: unknown, actorId: string) {
  if (!Types.ObjectId.isValid(teacherId) || !Array.isArray(classIds) || classIds.length > 200 ||
      classIds.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id))) {
    throw new ApiError(400, "A teacher ID and a list of valid class IDs are required.");
  }
  const teacher = await User.findOne({
    _id: teacherId,
    $or: [{ role: "teacher" }, { role: "student", requestedRole: "teacher" }],
    status: { $in: ["active", "pending"] }
  });
  if (!teacher) throw new ApiError(404, "Teacher profile not found.");
  const uniqueIds = [...new Set(classIds as string[])];
  const classes = await SchoolClass.find({ _id: { $in: uniqueIds } }).select("_id");
  if (classes.length !== uniqueIds.length) throw new ApiError(400, "One or more classes do not exist.");
  const assignedAt = new Date();
  const actor = new Types.ObjectId(actorId);
  const session = await User.db.startSession();
  try {
    await session.withTransaction(async () => {
      if (classes.length) {
        await TeacherClass.bulkWrite(classes.map((schoolClass) => ({
          updateOne: {
            filter: { teacherId: teacher._id, classId: schoolClass._id },
            update: { $setOnInsert: { teacherId: teacher._id, classId: schoolClass._id, assignedBy: actor, assignedAt } },
            upsert: true
          }
        })), { session });
      }
      await SchoolClass.updateMany(
        { _id: { $in: classes.map((schoolClass) => schoolClass._id) } },
        { $addToSet: { teacherIds: teacher._id } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
  await recordAdminAction(actorId, "teacher.classes_assigned", teacherId, {
    classIds: classes.map((schoolClass) => schoolClass._id.toString())
  });
  return TeacherClass.find({ teacherId: teacher._id }).populate("classId").lean();
}

export async function approveRegistration(userId: string, actorId: string) {
  if (!Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID.");
  const target = await User.findOne({ _id: userId, status: "pending" });
  if (!target) throw new ApiError(404, "Pending registration not found.");
  if (!target.emailVerified) throw new ApiError(400, "The user must verify their email before approval.");
  const requestedRole = getApprovedRegistrationRole(target.requestedRole ?? "student");
  if (requestedRole === "parent") {
    const linkedStudentIds = await ParentStudent.find({
      parentId: target._id,
      status: "active"
    }).distinct("studentId");
    const hasVerifiedChild = await User.exists({
      _id: { $in: linkedStudentIds },
      role: "student",
      status: "active",
      isActive: true
    });
    if (!hasVerifiedChild) throw new ApiError(400, "Link and verify at least one student before approving a parent.");
  }
  const updated = await User.findOneAndUpdate(
    { _id: target._id, status: "pending" },
    {
      $set: {
        role: requestedRole,
        status: "active",
        isActive: true,
        approvedBy: new Types.ObjectId(actorId),
        approvedAt: new Date(),
        rejectionReason: null
      }
    },
    { new: true, runValidators: true }
  );
  if (!updated) throw new ApiError(409, "Registration status changed before approval.");
  await recordAdminAction(actorId, "registration.approved", userId, { role: requestedRole });
  return updated.toObject();
}

export async function rejectRegistration(userId: string, reason: unknown, actorId: string) {
  if (!Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID.");
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 500) {
    throw new ApiError(400, "A rejection reason between 1 and 500 characters is required.");
  }
  const target = await User.findOneAndUpdate(
    { _id: userId, status: "pending" },
    { $set: { status: "rejected", isActive: false, rejectionReason: reason.trim() } },
    { new: true, runValidators: true }
  );
  if (!target) throw new ApiError(404, "Pending registration not found.");
  await recordAdminAction(actorId, "registration.rejected", userId, { reason: reason.trim() });
  return target.toObject();
}

export async function assignStudentClass(studentId: string, classId: unknown, actorId?: string) {
  if (!Types.ObjectId.isValid(studentId) || typeof classId !== "string" || !Types.ObjectId.isValid(classId)) {
    throw new ApiError(400, "A valid student ID and class ID are required.");
  }
  const [student, schoolClass] = await Promise.all([
    User.findOne({ _id: studentId, role: "student", status: "active", isActive: true }),
    SchoolClass.findById(classId)
  ]);
  if (!student) throw new ApiError(404, "Active student profile not found.");
  if (!schoolClass) throw new ApiError(404, "Class not found.");
  const session = await User.db.startSession();
  try {
    await session.withTransaction(async () => {
      await SchoolClass.updateMany(
        { studentIds: student._id },
        { $pull: { studentIds: student._id } },
        { session }
      );
      await User.updateOne({ _id: student._id }, { $set: { classId: schoolClass._id } }, { session });
      await SchoolClass.updateOne({ _id: schoolClass._id }, { $addToSet: { studentIds: student._id } }, { session });
    });
  } finally {
    await session.endSession();
  }
  if (actorId) await recordAdminAction(actorId, "student.class_assigned", studentId, { classId });
  return User.findById(student._id);
}

export async function updateRelationships(userId: string, body: Record<string, unknown>, actorId?: string) {
  if (!Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID.");
  const profile = await User.findById(userId);
  if (!profile) throw new ApiError(404, "User not found.");
  if (profile.role === "parent" || profile.requestedRole === "parent") {
    return linkParentChildren(userId, body.linkedChildren, actorId);
  }
  if (profile.role === "student" && profile.requestedRole !== "teacher") {
    return assignStudentClass(userId, body.classId, actorId);
  }
  throw new ApiError(400, "Relationships can only be set for students and parents.");
}

export async function createClass(input: {
  className: string;
  section: string;
  academicYear: string;
  teacherIds: string[];
  studentIds: string[];
  assignedBy?: string;
}) {
  const teacherIds = [...new Set(input.teacherIds)];
  const studentIds = [...new Set(input.studentIds)];
  if (teacherIds.some((id) => !Types.ObjectId.isValid(id)) || studentIds.some((id) => !Types.ObjectId.isValid(id))) {
    throw new ApiError(400, "Invalid teacher or student ID.");
  }
  const [teachers, students] = await Promise.all([
    User.find({ _id: { $in: teacherIds }, role: "teacher", status: "active", isActive: true }).select("_id"),
    User.find({ _id: { $in: studentIds }, role: "student", status: "active", isActive: true }).select("_id")
  ]);
  if (teachers.length !== teacherIds.length || students.length !== studentIds.length) {
    throw new ApiError(400, "Assigned teachers and students must be active profiles with matching roles.");
  }
  const session = await User.db.startSession();
  let createdClass: Record<string, unknown> | null = null;
  try {
    await session.withTransaction(async () => {
      const [schoolClass] = await SchoolClass.create([{
        className: input.className.trim(),
        section: input.section.trim(),
        academicYear: input.academicYear.trim(),
        teacherIds: teachers.map((teacher) => teacher._id),
        studentIds: students.map((student) => student._id)
      }], { session });
      await User.updateMany(
        { _id: { $in: students.map((student) => student._id) }, classId: { $exists: true, $ne: null } },
        { $unset: { classId: 1 } },
        { session }
      );
      await User.updateMany({ _id: { $in: students.map((student) => student._id) } }, { $set: { classId: schoolClass._id } }, { session });
      await SchoolClass.updateMany(
        { _id: { $ne: schoolClass._id }, studentIds: { $in: students.map((student) => student._id) } },
        { $pull: { studentIds: { $in: students.map((student) => student._id) } } },
        { session }
      );
      if (input.assignedBy && teachers.length) {
        await TeacherClass.bulkWrite(teachers.map((teacher) => ({
          updateOne: {
            filter: { teacherId: teacher._id, classId: schoolClass._id },
            update: {
              $setOnInsert: {
                teacherId: teacher._id,
                classId: schoolClass._id,
                assignedBy: new Types.ObjectId(input.assignedBy),
                assignedAt: new Date()
              }
            },
            upsert: true
          }
        })), { session });
      }
      createdClass = schoolClass.toObject();
    });
  } finally {
    await session.endSession();
  }
  if (!createdClass) throw new ApiError(500, "Class creation did not complete.");
  if (input.assignedBy) await recordAdminAction(input.assignedBy, "class.created", undefined, {
    className: input.className.trim(),
    section: input.section.trim(),
    teacherIds,
    studentIds
  });
  return createdClass;
}
