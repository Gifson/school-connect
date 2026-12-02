import { Types } from "mongoose";
import { Homework, HomeworkSubmission, SchoolClass, TeacherClass, User } from "../models.js";
import type { UserProfile } from "../models.js";
import { canAccessHomework, canTeacherEnrollStudent } from "../permissions.js";
import * as schoolRepository from "../repositories/school.repository.js";
import { ApiError } from "../utils/ApiError.js";

const isComplete = (status: string) => status === "complete" || status === "submitted";

function progress(homework: Array<{ _id: Types.ObjectId; dueDate: Date }>, submissions: Array<{ homeworkId: Types.ObjectId; submissionStatus: string }>) {
  const submittedIds = new Set(submissions.filter((item) => isComplete(item.submissionStatus)).map((item) => item.homeworkId.toString()));
  const completed = homework.filter((item) => submittedIds.has(item._id.toString())).length;
  const pending = homework.length - completed;
  const overdue = homework.filter((item) => !submittedIds.has(item._id.toString()) && item.dueDate.getTime() < Date.now()).length;
  return { total: homework.length, completed, pending, overdue };
}

export async function getTeacherHomework(teacher: UserProfile) {
  const classes = await schoolRepository.getClassesForTeacher(teacher._id);
  return schoolRepository.getTeacherHomework(classes.map((item) => item._id));
}

export async function getStudentSnapshot(student: UserProfile) {
  const [homework, announcements] = await Promise.all([
    schoolRepository.getStudentHomework(student),
    schoolRepository.getStudentAnnouncements(student.classId)
  ]);
  const submissions = await schoolRepository.getSubmissions(homework.map((item) => item._id), [student._id]);
  return {
    homework,
    announcements,
    submissions,
    progress: progress(homework, submissions)
  };
}

export async function getTeacherSnapshot(teacher: UserProfile) {
  const classes = await schoolRepository.getClassesForTeacher(teacher._id);
  const classIds = classes.map((item) => item._id);
  const [students, homework, announcements] = await Promise.all([
    schoolRepository.getStudentsForClasses(classIds),
    schoolRepository.getTeacherHomework(classIds),
    schoolRepository.getTeacherAnnouncements(teacher._id, classIds)
  ]);
  const submissions = await schoolRepository.getSubmissions(homework.map((item) => item._id));
  return { classes, students, homework, announcements, submissions };
}

export async function getTeacherStudents(teacher: UserProfile) {
  const classes = await schoolRepository.getClassesForTeacher(teacher._id);
  const classIds = classes.map((item) => item._id);
  const students = await schoolRepository.getStudentsForClasses(classIds);
  const homework = await schoolRepository.getTeacherHomework(classIds);
  const submissions = await schoolRepository.getSubmissions(
    homework.map((item) => item._id),
    students.map((student) => student._id)
  );
  const submissionByStudentAndHomework = new Map(
    submissions.map((submission) => [
      `${submission.studentId.toString()}:${submission.homeworkId.toString()}`,
      submission.submissionStatus
    ])
  );

  return students.map((student) => {
    const studentId = student._id.toString();
    const schoolClass = student.classId
      ? classes.find((item) => item._id.equals(student.classId))
      : undefined;
    const studentHomework = homework.filter((item) =>
      item.classId.toString() === student.classId?.toString() &&
      (!item.assignedStudentIds.length || item.assignedStudentIds.some((id) => id.toString() === studentId))
    );
    const assignments = studentHomework.map((item) => ({
      _id: item._id,
      title: item.title,
      subject: item.subject,
      dueDate: item.dueDate,
      submissionStatus: submissionByStudentAndHomework.get(`${studentId}:${item._id.toString()}`) ?? "pending"
    }));
    return {
      _id: student._id,
      fullName: student.fullName,
      email: student.email,
      profileImage: student.profileImage,
      classId: student.classId,
      className: schoolClass?.className ?? "Class",
      section: schoolClass?.section ?? "",
      lastLoginAt: student.lastLoginAt,
      lastSeenAt: student.lastSeenAt,
      assignments,
      completedAssignments: assignments.filter((item) => isComplete(item.submissionStatus)).length,
      totalAssignments: assignments.length
    };
  });
}

export async function createTeacherClass(teacher: UserProfile, body: Record<string, unknown>) {
  const { className, section, academicYear } = body;
  if (typeof className !== "string" || !className.trim() || className.trim().length > 100 ||
      typeof section !== "string" || !section.trim() || section.trim().length > 32 ||
      typeof academicYear !== "string" || !academicYear.trim() || academicYear.trim().length > 20) {
    throw new ApiError(400, "Class name, section, and academic year are required (maximum lengths: 100, 32, and 20).");
  }
  const normalizedClassName = className.trim();
  const normalizedSection = section.trim();
  const normalizedAcademicYear = academicYear.trim();
  if (await SchoolClass.exists({
    className: normalizedClassName,
    section: normalizedSection,
    academicYear: normalizedAcademicYear
  })) {
    throw new ApiError(409, "That class section already exists for this academic year.");
  }

  const session = await User.db.startSession();
  let createdClass: Record<string, unknown> | null = null;
  try {
    await session.withTransaction(async () => {
      const [schoolClass] = await SchoolClass.create([{
        className: normalizedClassName,
        section: normalizedSection,
        academicYear: normalizedAcademicYear,
        teacherIds: [teacher._id],
        studentIds: []
      }], { session });
      await TeacherClass.create([{
        teacherId: teacher._id,
        classId: schoolClass._id,
        assignedBy: teacher._id,
        assignedAt: new Date()
      }], { session });
      createdClass = schoolClass.toObject();
    });
  } finally {
    await session.endSession();
  }
  if (!createdClass) throw new ApiError(500, "Class section creation did not complete.");
  return createdClass;
}

export async function getTeacherEligibleStudents(teacher: UserProfile) {
  const classIds = await TeacherClass.find({ teacherId: teacher._id }).distinct("classId");
  const candidates = await User.find({
    role: "student",
    status: "active",
    isActive: true,
    $or: [{ classId: null }, { classId: { $in: classIds } }]
  })
    .select("_id fullName email classId")
    .sort({ fullName: 1 });
  if (!candidates.length) return candidates;
  const memberships = await SchoolClass.find({ studentIds: { $in: candidates.map((student) => student._id) } })
    .select("_id studentIds")
    .lean();
  const classIdsByStudent = new Map<string, string[]>();
  for (const schoolClass of memberships) {
    for (const studentId of schoolClass.studentIds) {
      const key = studentId.toString();
      const existing = classIdsByStudent.get(key) ?? [];
      existing.push(schoolClass._id.toString());
      classIdsByStudent.set(key, existing);
    }
  }
  const assignedClassIds = classIds.map((assignedId) => assignedId.toString());
  return candidates.filter((student) => canTeacherEnrollStudent(
    assignedClassIds,
    student.classId?.toString(),
    classIdsByStudent.get(student._id.toString()) ?? []
  ));
}

export async function enrollTeacherStudents(
  teacher: UserProfile,
  classId: string,
  requestedStudentIds: unknown
) {
  if (!Types.ObjectId.isValid(classId)) throw new ApiError(400, "Invalid class ID.");
  if (!Array.isArray(requestedStudentIds) || !requestedStudentIds.length ||
      requestedStudentIds.length > 100 ||
      requestedStudentIds.some((studentId) => typeof studentId !== "string" || !Types.ObjectId.isValid(studentId))) {
    throw new ApiError(400, "Provide between 1 and 100 valid student IDs.");
  }
  const studentIds = [...new Set(requestedStudentIds as string[])];
  if (studentIds.length !== requestedStudentIds.length) {
    throw new ApiError(400, "Student IDs must not contain duplicates.");
  }
  const teacherClassIds = await TeacherClass.find({ teacherId: teacher._id }).distinct("classId");
  if (!teacherClassIds.some((assignedId) => assignedId.toString() === classId)) {
    throw new ApiError(403, "You are not assigned to this class.");
  }

  const session = await User.db.startSession();
  try {
    await session.withTransaction(async () => {
      const currentAssignment = await TeacherClass.exists({ teacherId: teacher._id, classId }).session(session);
      if (!currentAssignment) throw new ApiError(403, "You are not assigned to this class.");
      const targetClass = await SchoolClass.exists({ _id: classId }).session(session);
      if (!targetClass) throw new ApiError(404, "Class not found.");
      const eligibleStudents = await User.find({
        _id: { $in: studentIds },
        role: "student",
        status: "active",
        isActive: true
      }).select("_id classId").session(session);
      if (eligibleStudents.length !== studentIds.length) {
        throw new ApiError(403, "Students must have active student accounts.");
      }

      const eligibleIds = eligibleStudents.map((student) => student._id);
      const memberships = await SchoolClass.find({ studentIds: { $in: eligibleIds } })
        .select("_id studentIds")
        .session(session);
      const classIdsByStudent = new Map<string, string[]>();
      for (const schoolClass of memberships) {
        for (const studentId of schoolClass.studentIds) {
          const key = studentId.toString();
          const existing = classIdsByStudent.get(key) ?? [];
          existing.push(schoolClass._id.toString());
          classIdsByStudent.set(key, existing);
        }
      }
      const assignedClassIds = teacherClassIds.map((assignedId) => assignedId.toString());
      if (eligibleStudents.some((student) => !canTeacherEnrollStudent(
        assignedClassIds,
        student.classId?.toString(),
        classIdsByStudent.get(student._id.toString()) ?? [],
        classId
      ))) {
        throw new ApiError(403, "Students must be unassigned or in your classes. Moving students from another teacher's class requires an administrator.");
      }
      await SchoolClass.updateMany(
        { _id: { $in: teacherClassIds }, studentIds: { $in: eligibleIds } },
        { $pull: { studentIds: { $in: eligibleIds } } },
        { session }
      );
      await User.updateMany(
        { _id: { $in: eligibleIds } },
        { $set: { classId } },
        { session, runValidators: true }
      );
      await SchoolClass.updateOne(
        { _id: classId },
        { $addToSet: { studentIds: { $each: eligibleIds } } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
  const schoolClass = await SchoolClass.findById(classId);
  if (!schoolClass) throw new ApiError(404, "Class not found.");
  return schoolClass;
}

export async function getTeacherSubmissions(teacher: UserProfile) {
  const classes = await schoolRepository.getClassesForTeacher(teacher._id);
  const homework = await schoolRepository.getTeacherHomework(classes.map((item) => item._id));
  return schoolRepository.getSubmissions(homework.map((item) => item._id));
}

export async function getParentChildren(parent: UserProfile) {
  return schoolRepository.getChildrenForParent(parent._id);
}

async function getLinkedChild(parent: UserProfile, studentId: string) {
  if (!Types.ObjectId.isValid(studentId)) throw new ApiError(400, "Invalid student ID.");
  const child = await schoolRepository.getParentLinkedChild(parent, studentId);
  if (!child) throw new ApiError(403, "This student is not linked to your parent account.");
  return child;
}

export async function getChildSnapshot(parent: UserProfile, studentId: string) {
  const child = await getLinkedChild(parent, studentId);
  const [homework, announcements] = await Promise.all([
    schoolRepository.getChildHomework(child),
    schoolRepository.getStudentAnnouncements(child.classId)
  ]);
  const submissions = await schoolRepository.getSubmissions(homework.map((item) => item._id), [child._id]);
  return { child, homework, announcements, submissions, progress: progress(homework, submissions) };
}

export async function getParentSnapshot(parent: UserProfile) {
  const children = await getParentChildren(parent);
  const childSummaries = await Promise.all(children.map(async (child) => {
    const snapshot = await getChildSnapshot(parent, child._id.toString());
    return {
      child: {
        _id: child._id,
        fullName: child.fullName,
        profileImage: child.profileImage,
        classId: child.classId
      },
      progress: snapshot.progress,
      homework: snapshot.homework,
      submissions: snapshot.submissions
    };
  }));
  const classIds = [...new Set(children.map((child) => child.classId?.toString()).filter((value): value is string => !!value))]
    .map((classId) => new Types.ObjectId(classId));
  const announcements = await schoolRepository.getParentAnnouncements(parent._id, classIds);
  return { children: childSummaries, announcements };
}

export async function getParentAnnouncements(parent: UserProfile) {
  const children = await getParentChildren(parent);
  const classIds = [...new Set(children.map((child) => child.classId?.toString()).filter((value): value is string => !!value))]
    .map((classId) => new Types.ObjectId(classId));
  return schoolRepository.getParentAnnouncements(parent._id, classIds);
}

export async function createTeacherHomework(teacher: UserProfile, body: Record<string, unknown>) {
  const { title, description, subject, classId, dueDate } = body;
  if (typeof title !== "string" || !title.trim() || typeof description !== "string" || !description.trim() ||
      typeof subject !== "string" || !subject.trim() || typeof classId !== "string" || !Types.ObjectId.isValid(classId) ||
      typeof dueDate !== "string" || !Number.isFinite(new Date(dueDate).getTime())) {
    throw new ApiError(400, "A title, description, subject, valid class, and due date are required.");
  }
  const [schoolClass, teacherAssignment] = await Promise.all([
    SchoolClass.findById(classId),
    TeacherClass.exists({ teacherId: teacher._id, classId })
  ]);
  if (!schoolClass || !teacherAssignment) throw new ApiError(403, "You are not assigned to this class.");
  const requestedStudents = body.assignedStudentIds ?? [];
  if (!Array.isArray(requestedStudents) || requestedStudents.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id))) {
    throw new ApiError(400, "Assigned student IDs must be valid MongoDB IDs.");
  }
  const assignedStudentIds = [...new Set(requestedStudents as string[])];
  if (assignedStudentIds.some((studentId) => !schoolClass.studentIds.some((memberId) => memberId.toString() === studentId))) {
    throw new ApiError(400, "Homework may only be assigned to students in this class.");
  }
  if (assignedStudentIds.length) {
    const activeStudents = await User.countDocuments({
      _id: { $in: assignedStudentIds }, role: "student", status: "active", isActive: true, classId: schoolClass._id
    });
    if (activeStudents !== assignedStudentIds.length) throw new ApiError(400, "All assigned students must be active class members.");
  }
  return Homework.create({
    title: title.trim(),
    description: description.trim(),
    subject: subject.trim(),
    classId: schoolClass._id,
    assignedStudentIds,
    dueDate: new Date(dueDate),
    teacherId: teacher._id
  });
}

export async function updateTeacherHomework(teacher: UserProfile, homeworkId: string, body: Record<string, unknown>) {
  if (!Types.ObjectId.isValid(homeworkId)) throw new ApiError(400, "Invalid homework ID.");
  const homework = await Homework.findOne({ _id: homeworkId, teacherId: teacher._id });
  if (!homework) throw new ApiError(404, "Homework not found or not owned by you.");
  for (const field of ["title", "description", "subject"] as const) {
    if (field in body) {
      if (typeof body[field] !== "string" || !body[field].trim()) throw new ApiError(400, `${field} is required.`);
      homework.set(field, body[field].trim());
    }
  }
  if ("dueDate" in body) {
    if (typeof body.dueDate !== "string" || !Number.isFinite(new Date(body.dueDate).getTime())) {
      throw new ApiError(400, "A valid due date is required.");
    }
    homework.dueDate = new Date(body.dueDate);
  }
  await homework.save();
  return homework;
}

export async function deleteTeacherHomework(teacher: UserProfile, homeworkId: string) {
  if (!Types.ObjectId.isValid(homeworkId)) throw new ApiError(400, "Invalid homework ID.");
  const homework = await Homework.findOneAndDelete({ _id: homeworkId, teacherId: teacher._id });
  if (!homework) throw new ApiError(404, "Homework not found or not owned by you.");
  await HomeworkSubmission.deleteMany({ homeworkId: homework._id });
}

export async function createTeacherAnnouncement(teacher: UserProfile, body: Record<string, unknown>) {
  const { title, description, targetClassIds } = body;
  if (typeof title !== "string" || !title.trim() || typeof description !== "string" || !description.trim() ||
      !Array.isArray(targetClassIds) || targetClassIds.length === 0 ||
      targetClassIds.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id))) {
    throw new ApiError(400, "A title, description, and valid target classes are required.");
  }
  const uniqueClassIds = [...new Set(targetClassIds as string[])];
  const classes = await TeacherClass.find({ teacherId: teacher._id, classId: { $in: uniqueClassIds } }).select("classId");
  if (classes.length !== uniqueClassIds.length) throw new ApiError(403, "You can only announce to your assigned classes.");
  return schoolRepository.createClassAnnouncement({
    teacherId: teacher._id,
    title: title.trim(),
    description: description.trim(),
    targetClassIds: uniqueClassIds
  });
}

export async function getHomeworkStatusForStudent(student: UserProfile, homeworkId: string, submissionStatus: unknown) {
  if (!Types.ObjectId.isValid(homeworkId)) throw new ApiError(400, "Invalid homework ID.");
  if (submissionStatus !== "submitted" && submissionStatus !== "complete") {
    throw new ApiError(400, "Invalid submission status.");
  }
  const homework = await Homework.findById(homeworkId);
  if (!homework) throw new ApiError(404, "Homework not found.");
  const accessible = canAccessHomework(
    { id: student._id.toString(), role: "student", classId: student.classId?.toString() },
    {
      classId: homework.classId.toString(),
      teacherId: homework.teacherId.toString(),
      assignedStudentIds: homework.assignedStudentIds.map((id) => id.toString())
    }
  );
  if (!accessible) throw new ApiError(403, "This homework is not assigned to you.");
  return HomeworkSubmission.findOneAndUpdate(
    { homeworkId: homework._id, studentId: student._id },
    { submissionStatus, submittedAt: new Date() },
    { upsert: true, new: true, runValidators: true }
  );
}

export async function getTeacherClasses(teacher: UserProfile) {
  return schoolRepository.getClassesForTeacher(teacher._id);
}

export async function getStudentAnnouncements(student: UserProfile) {
  return schoolRepository.getStudentAnnouncements(student.classId);
}

export async function getTeacherAnnouncements(teacher: UserProfile) {
  const classes = await schoolRepository.getClassesForTeacher(teacher._id);
  return schoolRepository.getTeacherAnnouncements(teacher._id, classes.map((item) => item._id));
}
