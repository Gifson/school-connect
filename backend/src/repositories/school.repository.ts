import {
  Announcement, Homework, HomeworkSubmission, ParentStudent, SchoolClass, TeacherClass, User
} from "../models.js";
import type { UserProfile } from "../models.js";

export function getClassesForTeacher(teacherId: UserProfile["_id"]) {
  return TeacherClass.find({ teacherId }).distinct("classId")
    .then((classIds) => SchoolClass.find({ _id: { $in: classIds } }).sort({ className: 1, section: 1 }));
}

export function getClassesForStudent(studentId: UserProfile["_id"]) {
  return SchoolClass.find({ studentIds: studentId }).sort({ className: 1, section: 1 });
}

export function getClassesForChildren(studentIds: UserProfile["linkedChildren"]) {
  return SchoolClass.find({ studentIds: { $in: studentIds } }).sort({ className: 1, section: 1 });
}

export function getStudentsForClasses(classIds: unknown[]) {
  return User.find({ role: "student", status: "active", isActive: true, classId: { $in: classIds } })
    .select("_id fullName email profileImage classId lastLoginAt lastSeenAt")
    .sort({ fullName: 1 });
}

export function getChildrenByIds(studentIds: UserProfile["linkedChildren"]) {
  return User.find({ _id: { $in: studentIds }, role: "student", status: "active", isActive: true })
    .select("_id fullName profileImage classId");
}

export async function getChildrenForParent(parentId: UserProfile["_id"]) {
  const studentIds = await getChildIdsForParent(parentId);
  return getChildrenByIds(studentIds);
}

export async function getChildIdsForParent(parentId: UserProfile["_id"]) {
  const studentIds = await ParentStudent.find({ parentId, status: "active" }).distinct("studentId");
  const activeChildren = await User.find({
    _id: { $in: studentIds }, role: "student", status: "active", isActive: true
  }).select("_id");
  return activeChildren.map((child) => child._id);
}

export function getStudentHomework(student: UserProfile) {
  return Homework.find({
    $or: [
      { assignedStudentIds: student._id },
      { assignedStudentIds: { $size: 0 }, classId: student.classId }
    ]
  }).sort({ dueDate: 1 });
}

export function getChildHomework(student: UserProfile) {
  return Homework.find({
    $or: [
      { assignedStudentIds: student._id },
      { assignedStudentIds: { $size: 0 }, classId: student.classId }
    ]
  }).sort({ dueDate: 1 });
}

export function getTeacherHomework(classIds: unknown[]) {
  return Homework.find({ classId: { $in: classIds } }).sort({ dueDate: 1 });
}

export function getSubmissions(homeworkIds: unknown[], studentIds?: unknown[]) {
  return HomeworkSubmission.find({
    homeworkId: { $in: homeworkIds },
    ...(studentIds ? { studentId: { $in: studentIds } } : {})
  }).sort({ submittedAt: -1 });
}

export function getStudentAnnouncements(classId: UserProfile["classId"]) {
  return Announcement.find({ targetClassIds: classId }).sort({ createdAt: -1 });
}

export function getTeacherAnnouncements(teacherId: UserProfile["_id"], classIds: unknown[]) {
  return Announcement.find({
    $or: [{ teacherId }, { targetClassIds: { $in: classIds } }]
  }).sort({ createdAt: -1 });
}

export function getParentAnnouncements(parentId: UserProfile["_id"], classIds: unknown[]) {
  return Announcement.find({
    $or: [{ targetParentIds: parentId }, { targetClassIds: { $in: classIds } }]
  }).sort({ createdAt: -1 });
}

export async function getParentLinkedChild(parent: UserProfile, studentId: string) {
  const isLinked = await ParentStudent.exists({
    parentId: parent._id,
    studentId,
    status: "active"
  });
  if (!isLinked) return null;
  return User.findOne({ _id: studentId, role: "student", status: "active", isActive: true });
}

export async function createClassAnnouncement(input: {
  teacherId: UserProfile["_id"];
  title: string;
  description: string;
  targetClassIds: string[];
}) {
  return Announcement.create(input);
}
