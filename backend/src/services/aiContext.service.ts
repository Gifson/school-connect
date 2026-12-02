import { Types } from "mongoose";
import {
  AdminAuditLog, Announcement, Homework, HomeworkSubmission, Message, ParentStudent,
  SchoolClass, TeacherClass, User
} from "../models.js";
import type { UserProfile } from "../models.js";
import type { AiAction } from "../types/ai.js";
import type { UserRole } from "../types/rbac.js";
import * as schoolService from "./schoolData.service.js";
import { ApiError } from "../utils/ApiError.js";

export interface AiContextReference {
  kind: "homework" | "class" | "child" | "announcement" | "message";
  id: string;
}

export interface AiContext {
  text: string;
  references: AiContextReference[];
  directResponse?: string;
}

interface AiContextRequest {
  homeworkId?: string;
  classId?: string;
  childId?: string;
  messageId?: string;
  notes?: string;
}

const formatDate = (value: Date | string) => new Date(value).toISOString().slice(0, 10);
const noContext = (): AiContext => ({ text: "", references: [] });

function requireId(value: string, label: string): void {
  if (!Types.ObjectId.isValid(value)) throw new ApiError(400, `Invalid ${label} ID.`);
}

async function getAuthorizedHomework(
  profile: UserProfile,
  requestedHomeworkId?: string,
  childId?: string,
  classId?: string
): Promise<{ rows: Array<Record<string, unknown>>; references: AiContextReference[] }> {
  if (profile.role === "student") {
    const snapshot = await schoolService.getStudentSnapshot(profile);
    const homework = requestedHomeworkId
      ? snapshot.homework.filter((item) => item._id.toString() === requestedHomeworkId)
      : snapshot.homework.slice(0, 15);
    if (requestedHomeworkId && !homework.length) throw new ApiError(404, "Homework was not found or is not accessible.");
    return {
      rows: homework.map((item) => ({
        title: item.title,
        subject: item.subject,
        description: item.description,
        dueDate: formatDate(item.dueDate)
      })),
      references: homework.map((item) => ({ kind: "homework", id: item._id.toString() }))
    };
  }

  if (profile.role === "parent") {
    const children = childId
      ? [await schoolService.getParentChildren(profile).then((items) => {
        const child = items.find((item) => item._id.toString() === childId);
        if (!child) throw new ApiError(404, "Linked child was not found.");
        return child;
      })]
      : await schoolService.getParentChildren(profile);
    const snapshots = await Promise.all(children.map((child) =>
      schoolService.getChildSnapshot(profile, child._id.toString())
    ));
    const rows = snapshots.flatMap(({ child, homework }) => {
      const selectedHomework = requestedHomeworkId
        ? homework.filter((item) => item._id.toString() === requestedHomeworkId)
        : homework.slice(0, 15);
      return selectedHomework.map((item) => ({
        childName: child.fullName,
        title: item.title,
        subject: item.subject,
        description: item.description,
        dueDate: formatDate(item.dueDate)
      }));
    });
    if (requestedHomeworkId && !rows.length) throw new ApiError(404, "Homework was not found or is not accessible.");
    return {
      rows,
      references: snapshots.flatMap(({ child, homework }) =>
        [
          { kind: "child" as const, id: child._id.toString() },
          ...homework.filter((item) => !requestedHomeworkId || item._id.toString() === requestedHomeworkId)
            .map((item) => ({ kind: "homework" as const, id: item._id.toString() }))
        ]
      )
    };
  }

  if (profile.role === "teacher") {
    let classes = await schoolService.getTeacherClasses(profile);
    if (classId) {
      requireId(classId, "class");
      classes = classes.filter((item) => item._id.toString() === classId);
      if (!classes.length) throw new ApiError(404, "Class was not found or is not assigned to you.");
    }
    if (childId) throw new ApiError(400, "A child ID is not a valid teacher context.");
    if (requestedHomeworkId) {
      requireId(requestedHomeworkId, "homework");
      const homework = await Homework.findOne({
        _id: requestedHomeworkId,
        classId: { $in: classes.map((item) => item._id) }
      });
      if (!homework) throw new ApiError(404, "Homework was not found or is not accessible.");
      return {
        rows: [{
          title: homework.title,
          subject: homework.subject,
          description: homework.description,
          dueDate: formatDate(homework.dueDate)
        }],
        references: [{ kind: "homework", id: homework._id.toString() }]
      };
    }
    const homework = await Homework.find({ classId: { $in: classes.map((item) => item._id) } })
      .sort({ dueDate: 1 })
      .limit(15)
      .select("title subject description dueDate classId")
      .lean();
    return {
      rows: homework.map((item) => ({
        title: item.title,
        subject: item.subject,
        description: item.description,
        dueDate: formatDate(item.dueDate)
      })),
      references: [
        ...classes.map((item) => ({ kind: "class" as const, id: item._id.toString() })),
        ...homework.map((item) => ({ kind: "homework" as const, id: item._id.toString() }))
      ]
    };
  }
  return { rows: [], references: [] };
}

async function getTeacherPerformance(profile: UserProfile, classId?: string) {
  const classes = await schoolService.getTeacherClasses(profile);
  let selectedClasses = classes;
  if (classId) {
    requireId(classId, "class");
    selectedClasses = classes.filter((item) => item._id.toString() === classId);
    if (!selectedClasses.length) throw new ApiError(404, "Class was not found or is not assigned to you.");
  }
  const students = await schoolService.getTeacherStudents(profile);
  const classIds = new Set(selectedClasses.map((item) => item._id.toString()));
  const rows = students
    .filter((student) => classIds.has(student.classId?.toString() ?? ""))
    .slice(0, 40)
    .map((student) => ({
      studentName: student.fullName,
      className: `${student.className} ${student.section}`.trim(),
      assignmentsCompleted: student.completedAssignments,
      assignmentsTotal: student.totalAssignments,
      incompleteAssignments: Math.max(0, student.totalAssignments - student.completedAssignments)
    }));
  return {
    rows,
    references: selectedClasses.map((item) => ({ kind: "class" as const, id: item._id.toString() }))
  };
}

async function getAdminSummary(action: AiAction): Promise<AiContext> {
  const [
    usersByRoleAndStatus,
    classCount,
    homeworkCount,
    announcementCount,
    pendingApprovalCount,
    unverifiedAccountCount,
    recentAudit
  ] = await Promise.all([
    User.aggregate([
      { $group: { _id: { role: "$role", status: "$status" }, count: { $sum: 1 } } },
      { $sort: { "_id.role": 1, "_id.status": 1 } }
    ]),
    SchoolClass.countDocuments(),
    Homework.countDocuments(),
    Announcement.countDocuments(),
    User.countDocuments({ status: "pending" }),
    User.countDocuments({ emailVerified: false }),
    action === "school-activity" || action === "incomplete-admin-tasks"
      ? AdminAuditLog.find().sort({ createdAt: -1 }).limit(10).select("action createdAt").lean()
      : Promise.resolve([])
  ]);
  const completedSubmissionCount = await HomeworkSubmission.countDocuments({
    submissionStatus: { $in: ["submitted", "complete"] }
  });
  const activeTeachersWithoutClasses = await User.countDocuments({
    role: "teacher",
    status: "active",
    isActive: true,
    _id: { $nin: await TeacherClass.distinct("teacherId") }
  });
  const activeParentsWithoutLinks = await User.countDocuments({
    role: "parent",
    status: "active",
    isActive: true,
    _id: { $nin: await ParentStudent.distinct("parentId") }
  });
  return {
    text: JSON.stringify({
      usersByRoleAndStatus,
      classCount,
      homeworkCount,
      announcementCount,
      pendingApprovalCount,
      unverifiedAccountCount,
      completedSubmissionCount,
      activeTeachersWithoutClasses,
      activeParentsWithoutLinks,
      recentAdminActions: recentAudit.map((entry) => ({ action: entry.action, date: formatDate(entry.createdAt) }))
    }),
    references: []
  };
}

async function getAuthorizedAnnouncements(profile: UserProfile) {
  if (profile.role === "student") {
    return schoolService.getStudentAnnouncements(profile);
  }
  if (profile.role === "parent") {
    return schoolService.getParentAnnouncements(profile);
  }
  if (profile.role === "teacher") {
    return schoolService.getTeacherAnnouncements(profile);
  }
  return Announcement.find().sort({ createdAt: -1 }).limit(15).lean();
}

export async function buildAiContext(
  profile: UserProfile,
  action: AiAction,
  request: AiContextRequest
): Promise<AiContext> {
  if (action === "attendance-summary") {
    return {
      text: "",
      references: [],
      directResponse: "Attendance records are not currently available in Smart School Connect, so I can't provide a verified attendance summary."
    };
  }

  if (action === "notes-summary") {
    if (profile.role !== "student") throw new ApiError(403, "Only students can summarize their study notes.");
    if (!request.notes?.trim()) throw new ApiError(400, "Attach or paste study notes to summarize.");
    return noContext();
  }

  if (["homework-explanation", "homework-summary", "homework-deadlines", "upcoming-homework"].includes(action)) {
    const result = await getAuthorizedHomework(profile, request.homeworkId, request.childId, request.classId);
    return { text: JSON.stringify(result.rows), references: result.references };
  }

  if (["learning-progress", "child-progress", "weekly-summary"].includes(action)) {
    if (profile.role === "student") {
      const snapshot = await schoolService.getStudentSnapshot(profile);
      return {
        text: JSON.stringify({
          progress: snapshot.progress,
          upcomingHomework: snapshot.homework.slice(0, 12).map((item) => ({
            title: item.title,
            dueDate: formatDate(item.dueDate)
          }))
        }),
        references: snapshot.homework.slice(0, 12).map((item) => ({ kind: "homework", id: item._id.toString() }))
      };
    }
    if (profile.role === "parent") {
      const children = await schoolService.getParentChildren(profile);
      const selectedChildren = request.childId
        ? children.filter((child) => child._id.toString() === request.childId)
        : children;
      if (request.childId && !selectedChildren.length) throw new ApiError(404, "Linked child was not found.");
      const snapshots = await Promise.all(selectedChildren.map((child) =>
        schoolService.getChildSnapshot(profile, child._id.toString())
      ));
      return {
        text: JSON.stringify(snapshots.map(({ child, progress, homework }) => ({
          childName: child.fullName,
          progress,
          upcomingHomework: homework.slice(0, 12).map((item) => ({
            title: item.title,
            dueDate: formatDate(item.dueDate)
          }))
        }))),
        references: snapshots.flatMap(({ child, homework }) => [
          { kind: "child" as const, id: child._id.toString() },
          ...homework.slice(0, 12).map((item) => ({ kind: "homework" as const, id: item._id.toString() }))
        ])
      };
    }
    if (profile.role === "teacher") {
      const result = await getTeacherPerformance(profile, request.classId);
      return { text: JSON.stringify(result.rows), references: result.references };
    }
    return getAdminSummary(action);
  }

  if (action === "class-performance" || action === "support-needs") {
    if (profile.role !== "teacher") throw new ApiError(403, "This school data is only available to teachers.");
    const result = await getTeacherPerformance(profile, request.classId);
    return { text: JSON.stringify(result.rows), references: result.references };
  }

  if (action === "school-activity" || action === "pending-approvals" || action === "academic-report" ||
      action === "incomplete-admin-tasks" || action === "user-statistics") {
    if (profile.role !== "admin") throw new ApiError(403, "This school data is only available to administrators.");
    return getAdminSummary(action);
  }

  if (action === "announcement-summary" || action === "school-information") {
    const announcements = await getAuthorizedAnnouncements(profile);
    const selected = announcements.slice(0, 15);
    return {
      text: JSON.stringify(selected.map((item) => ({
        title: item.title,
        description: item.description,
        date: formatDate(item.createdAt)
      }))),
      references: selected.map((item) => ({ kind: "announcement", id: item._id.toString() }))
    };
  }

  if (action === "message-summary") {
    if (!request.messageId) throw new ApiError(400, "A message ID is required.");
    requireId(request.messageId, "message");
    const message = await Message.findOne({
      _id: request.messageId,
      $or: [{ senderId: profile._id }, { recipientIds: profile._id }]
    }).select("subject message createdAt");
    if (!message) throw new ApiError(404, "Message was not found or is not accessible.");
    return {
      text: JSON.stringify({ subject: message.subject, message: message.message, date: formatDate(message.createdAt) }),
      references: [{ kind: "message", id: message._id.toString() }]
    };
  }

  if (profile.role === "admin") return getAdminSummary(action);
  if (request.classId) requireId(request.classId, "class");
  return noContext();
}

export async function assertAiContextReferencesAuthorized(
  profile: UserProfile,
  references: AiContextReference[]
): Promise<void> {
  for (const reference of references) {
    if (reference.kind === "homework") {
      await buildAiContext(profile, "homework-explanation", { homeworkId: reference.id });
      continue;
    }
    if (reference.kind === "class") {
      if (profile.role !== "teacher" ||
          !(await schoolService.getTeacherClasses(profile)).some((item) => item._id.toString() === reference.id)) {
        throw new ApiError(404, "Conversation was not found.");
      }
      continue;
    }
    if (reference.kind === "child") {
      if (profile.role !== "parent" ||
          !(await schoolService.getParentChildren(profile)).some((item) => item._id.toString() === reference.id)) {
        throw new ApiError(404, "Conversation was not found.");
      }
      continue;
    }
    if (reference.kind === "announcement") {
      if (!(await getAuthorizedAnnouncements(profile)).some((item) => item._id.toString() === reference.id)) {
        throw new ApiError(404, "Conversation was not found.");
      }
      continue;
    }
    const message = await Message.findOne({
      _id: reference.id,
      $or: [{ senderId: profile._id }, { recipientIds: profile._id }]
    }).select("_id");
    if (!message) throw new ApiError(404, "Conversation was not found.");
  }
}

export function getRoleDescription(role: UserRole): string {
  const descriptions: Record<UserRole, string> = {
    student: "a student using the student's own school data",
    teacher: "a teacher using only classes assigned to that teacher",
    parent: "a parent using only information for linked children",
    admin: "a school administrator using aggregate school-management information"
  };
  return descriptions[role];
}
