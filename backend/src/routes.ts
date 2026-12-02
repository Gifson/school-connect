import { Router, Request, Response } from "express";
import mongoose, { Types } from "mongoose";
import {
  Announcement, Homework, HomeworkSubmission, Message, MessageReadReceipt, Notification, ParentStudent,
  SchoolClass, TeacherClass, User,
  UserProfile
} from "./models.js";
import { canAccessHomework, canViewMessageReadReceipt, roleHasPermission } from "./permissions.js";
import { authenticate } from "./middleware/authenticate.js";
import { requireActiveUser, requirePermission, requireRole as allowRoles, requireSchoolAdmin, requireVerifiedEmail } from "./middleware/authorize.js";
import * as schoolService from "./services/schoolData.service.js";
import { ApiError } from "./utils/ApiError.js";
import { asyncHandler, asyncHandler as asyncRoute } from "./utils/asyncHandler.js";
import { rbacRouter } from "./routes/rbac.routes.js";
import * as authController from "./controllers/auth.controller.js";
import * as roleController from "./controllers/role.controller.js";
import * as adminController from "./controllers/admin.controller.js";
import { aiRouter } from "./routes/ai.routes.js";

const router = Router();

function fail(status: number, message: string): never {
  throw new ApiError(status, message);
}

function getProfile(request: Request): UserProfile {
  const profile = request.user;
  if (!profile) return fail(401, "Authenticated profile is required.");
  return profile;
}

const auth = [authenticate, requireActiveUser, requireVerifiedEmail];
const authenticated = [authenticate];
const id = (value: string) => mongoose.isValidObjectId(value);
const routeParam = (request: Request, name: string): string => {
  const value = request.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
};

router.use(rbacRouter);
router.use(aiRouter);

const syncProfileHandler = asyncHandler(authController.syncProfile);
router.post("/users/profile", ...authenticated, syncProfileHandler);
router.post("/auth/sync", ...authenticated, syncProfileHandler);
router.post("/auth/presence", ...auth, asyncHandler(authController.recordPresence));

const currentProfileHandler = asyncHandler(authController.getCurrentProfile);
router.get("/users/me", ...auth, currentProfileHandler);
router.get("/auth/me", ...auth, currentProfileHandler);

router.patch("/users/me", ...auth, requirePermission("profile:update:self"), asyncHandler(authController.updateCurrentProfile));

router.get("/admin/users", ...auth, requireSchoolAdmin, asyncHandler(adminController.listUsers));
router.post("/admin/users", ...auth, requireSchoolAdmin, asyncHandler(adminController.createUser));
router.get("/admin/approvals", ...auth, requireSchoolAdmin, asyncHandler(adminController.listApprovals));
router.patch("/admin/users/:id/approve", ...auth, requireSchoolAdmin, asyncHandler(adminController.approveRegistration));
router.patch("/admin/users/:id/reject", ...auth, requireSchoolAdmin, asyncHandler(adminController.rejectRegistration));
router.patch("/admin/users/:id/profile", ...auth, requireSchoolAdmin, asyncHandler(adminController.updateProfile));
router.post("/admin/parents/:id/link-student", ...auth, requireSchoolAdmin, asyncHandler(adminController.linkParentStudents));
router.post("/admin/teachers/:id/assign-class", ...auth, requireSchoolAdmin, asyncHandler(adminController.assignTeacherClasses));
router.get("/admin/classes", ...auth, requireSchoolAdmin, asyncHandler(adminController.listClasses));
router.get("/admin/audit", ...auth, requireSchoolAdmin, asyncHandler(adminController.listAudit));

const assignRoleHandler = asyncHandler(adminController.assignRole);
router.patch("/users/:id/role", ...auth, requireSchoolAdmin, assignRoleHandler);
router.patch("/admin/users/:id/role", ...auth, requireSchoolAdmin, assignRoleHandler);

router.patch("/admin/users/:id/status", ...auth, requireSchoolAdmin, asyncHandler(adminController.changeStatus));
router.patch("/users/:id/relationships", ...auth, requireSchoolAdmin, asyncHandler(roleController.updateRelationships));
router.post("/classes", ...auth, requireSchoolAdmin, asyncHandler(roleController.createClass));

router.get("/classes", ...auth, allowRoles("student", "teacher", "parent"), asyncRoute(async (request, response) => {
  const profile = getProfile(request);
  let filter: Record<string, unknown> = {};
  if (profile.role === "teacher") {
    filter = { _id: { $in: await TeacherClass.find({ teacherId: profile._id }).distinct("classId") } };
  }
  else if (profile.role === "student") filter = { studentIds: profile._id };
  else if (profile.role === "parent") {
    const linkedIds = await ParentStudent.find({ parentId: profile._id, status: "active" }).distinct("studentId");
    const children = await User.find({
      _id: { $in: linkedIds }, role: "student", status: "active", isActive: true
    }).select("_id");
    filter = { studentIds: { $in: children.map((child) => child._id) } };
  }
  response.json({ classes: await SchoolClass.find(filter).lean() });
}));

router.get("/classes/:id/parents", ...auth, allowRoles("teacher"), asyncRoute(async (request, response) => {
  const classId = routeParam(request, "id");
  if (!id(classId)) return fail(400, "Invalid class ID.");
  const allowedClassIds = await TeacherClass.find({ teacherId: getProfile(request)._id }).distinct("classId");
  if (!allowedClassIds.some((allowedId) => allowedId.toString() === classId)) {
    return fail(404, "Class not found or not assigned to you.");
  }
  const schoolClass = await SchoolClass.findById(classId);
  if (!schoolClass) return fail(404, "Class not found or not assigned to you.");
  const parentIds = await ParentStudent.find({
    studentId: { $in: schoolClass.studentIds },
    status: "active"
  }).distinct("parentId");
  const parents = await User.find({
    _id: { $in: parentIds }, role: "parent", status: "active", isActive: true, emailVerified: true
  })
    .select("_id fullName email")
    .lean();
  response.json({ parents });
}));

router.get("/classes/:id/recipients", ...auth, allowRoles("teacher"), requirePermission("messages:create:linked-parents"), asyncRoute(async (request, response) => {
  const classId = routeParam(request, "id");
  if (!id(classId)) return fail(400, "Invalid class ID.");
  const teacherId = getProfile(request)._id;
  const isAssigned = await TeacherClass.exists({ teacherId, classId });
  if (!isAssigned) return fail(404, "Class not found or not assigned to you.");
  const schoolClass = await SchoolClass.findById(classId).select("studentIds");
  if (!schoolClass) return fail(404, "Class not found or not assigned to you.");
  const activeStudents = await User.find({
    _id: { $in: schoolClass.studentIds },
    role: "student",
    status: "active",
    isActive: true,
    emailVerified: true
  }).select("_id fullName email role").lean();
  const parentIds = await ParentStudent.find({
    studentId: { $in: activeStudents.map((student) => student._id) },
    status: "active"
  }).distinct("parentId");
  const parents = await User.find({
    _id: { $in: parentIds },
    role: "parent",
    status: "active",
    isActive: true,
    emailVerified: true
  }).select("_id fullName email role").lean();
  response.json({ recipients: [...activeStudents, ...parents].sort((a, b) => a.fullName.localeCompare(b.fullName)) });
}));

router.get(
  "/homework",
  ...auth,
  allowRoles("student", "teacher", "parent"),
  requirePermission("homework:read:self", "homework:read:assigned", "homework:read:linked-children"),
  asyncRoute(async (request, response) => {
  const profile = getProfile(request);
  let filter: Record<string, unknown> = {};
  let activeParentChildIds: Types.ObjectId[] = [];
  if (profile.role === "student") filter = { $or: [
    { assignedStudentIds: profile._id },
    { assignedStudentIds: { $size: 0 }, classId: profile.classId }
  ] };
  if (profile.role === "parent") {
    const linkedIds = await ParentStudent.find({ parentId: profile._id, status: "active" }).distinct("studentId");
    const children = await User.find({
      _id: { $in: linkedIds }, role: "student", status: "active", isActive: true
    }).select("_id classId");
    activeParentChildIds = children.map((child) => child._id);
    filter = { $or: [
      { assignedStudentIds: { $in: activeParentChildIds } },
      { assignedStudentIds: { $size: 0 }, classId: { $in: children.map((child) => child.classId).filter(Boolean) } }
    ] };
  }
  if (profile.role === "teacher") {
    const classes = await TeacherClass.find({ teacherId: profile._id }).select("classId");
    filter = { classId: { $in: classes.map((item) => item.classId) } };
  }
  const homework = await Homework.find(filter).sort({ dueDate: 1 }).lean();
  const submissions = profile.role === "student"
    ? await HomeworkSubmission.find({ studentId: profile._id, homeworkId: { $in: homework.map((item) => item._id) } }).lean()
    : profile.role === "parent"
      ? await HomeworkSubmission.find({
      studentId: { $in: activeParentChildIds },
        homeworkId: { $in: homework.map((item) => item._id) }
      }).lean()
    : profile.role === "teacher"
      ? await HomeworkSubmission.find({ homeworkId: { $in: homework.map((item) => item._id) } }).lean()
      : [];
  response.json({ homework, submissions });
  })
);

router.post("/homework", ...auth, allowRoles("teacher"), requirePermission("homework:create"), asyncRoute(async (request, response) => {
  const homework = await schoolService.createTeacherHomework(getProfile(request), request.body);
  response.status(201).json({ homework });
}));

router.patch("/homework/:id", ...auth, allowRoles("student", "teacher"), asyncRoute(async (request, response) => {
  const homeworkId = routeParam(request, "id");
  const profile = getProfile(request);
  if (profile.role === "student") {
    if (!roleHasPermission(profile.role, "homework:submit")) return fail(403, "Your role cannot submit homework.");
    const submission = await schoolService.getHomeworkStatusForStudent(profile, homeworkId, request.body.submissionStatus);
    return response.json({ submission });
  }
  if (!roleHasPermission(profile.role, "homework:update:own")) return fail(403, "Your role cannot edit homework.");
  const homework = await schoolService.updateTeacherHomework(profile, homeworkId, request.body);
  response.json({ homework });
}));

router.delete("/homework/:id", ...auth, allowRoles("teacher"), requirePermission("homework:delete:own"), asyncRoute(async (request, response) => {
  const homeworkId = routeParam(request, "id");
  await schoolService.deleteTeacherHomework(getProfile(request), homeworkId);
  response.status(204).end();
}));

router.get("/announcements", ...auth, allowRoles("student", "teacher", "parent"), requirePermission("announcements:read"), asyncRoute(async (request, response) => {
  const profile = getProfile(request);
  let filter: Record<string, unknown> = {};
  if (profile.role === "student") filter = { targetClassIds: profile.classId };
  if (profile.role === "parent") {
    const linkedIds = await ParentStudent.find({ parentId: profile._id, status: "active" }).distinct("studentId");
    const children = await User.find({
      _id: { $in: linkedIds }, role: "student", status: "active", isActive: true
    }).select("classId");
    filter = { $or: [{ targetParentIds: profile._id }, { targetClassIds: { $in: children.map((child) => child.classId) } }] };
  }
  if (profile.role === "teacher") {
    const classes = await TeacherClass.find({ teacherId: profile._id }).select("classId");
    filter = { $or: [{ teacherId: profile._id }, { targetClassIds: { $in: classes.map((item) => item.classId) } }] };
  }
  response.json({ announcements: await Announcement.find(filter).sort({ createdAt: -1 }).lean() });
}));

router.post("/announcements", ...auth, allowRoles("teacher"), requirePermission("announcements:create:assigned"), asyncRoute(async (request, response) => {
  const announcement = await schoolService.createTeacherAnnouncement(getProfile(request), request.body);
  response.status(201).json({ announcement });
}));

router.get("/messages", ...auth, allowRoles("student", "teacher", "parent"), requirePermission("messages:read"), asyncRoute(async (request, response) => {
  const profile = getProfile(request);
  const messages = await Message.find({ $or: [{ senderId: profile._id }, { recipientIds: profile._id }] }).sort({ createdAt: -1 }).lean();
  const messageIds = messages.map((message) => message._id);
  const receipts = messageIds.length
    ? await MessageReadReceipt.find({ messageId: { $in: messageIds } }).select("messageId userId readAt").lean()
    : [];
  const senderByMessage = new Map(messages.map((message) => [message._id.toString(), message.senderId.toString()]));
  const visibleReceipts = receipts.filter((receipt) => {
    const senderId = senderByMessage.get(receipt.messageId.toString());
    return !!senderId && canViewMessageReadReceipt(
      senderId,
      profile._id.toString(),
      receipt.userId.toString()
    );
  });
  const readerIds = [...new Set(visibleReceipts.map((receipt) => receipt.userId.toString()))];
  const readers = readerIds.length
    ? await User.find({ _id: { $in: readerIds } }).select("_id fullName").lean()
    : [];
  const readerNames = new Map(readers.map((reader) => [reader._id.toString(), reader.fullName]));
  const receiptsByMessage = new Map<string, Array<{ userId: string; fullName: string; readAt: Date }>>();
  for (const receipt of visibleReceipts) {
    const messageId = receipt.messageId.toString();
    const userId = receipt.userId.toString();
    const current = receiptsByMessage.get(messageId) ?? [];
    current.push({ userId, fullName: readerNames.get(userId) ?? "Recipient", readAt: receipt.readAt });
    receiptsByMessage.set(messageId, current);
  }
  response.json({
    messages: messages.map((message) => ({
      ...message,
      senderId: message.senderId.toString(),
      recipientIds: message.recipientIds.map((recipientId) => recipientId.toString()),
      readReceipts: receiptsByMessage.get(message._id.toString()) ?? []
    }))
  });
}));

router.patch("/messages/:id/read", ...auth, allowRoles("student", "parent"), requirePermission("messages:read"), asyncRoute(async (request, response) => {
  const messageId = routeParam(request, "id");
  if (!id(messageId)) return fail(400, "Invalid message ID.");
  const userId = getProfile(request)._id;
  const messageExists = await Message.exists({ _id: messageId, recipientIds: userId });
  if (!messageExists) return fail(404, "Message not found.");
  try {
    const receipt = await MessageReadReceipt.findOneAndUpdate(
      { messageId, userId },
      { $setOnInsert: { messageId, userId, readAt: new Date() } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    if (!receipt) return fail(500, "Could not record the message read receipt.");
    response.json({ receipt });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      const existingReceipt = await MessageReadReceipt.findOne({ messageId, userId });
      if (existingReceipt) return response.json({ receipt: existingReceipt });
    }
    throw error;
  }
}));

router.post("/messages", ...auth, allowRoles("teacher"), requirePermission("messages:create:linked-parents"), asyncRoute(async (request, response) => {
  const { subject, message, recipientIds, classId } = request.body as Record<string, unknown>;
  if (typeof subject !== "string" || !subject.trim() || subject.trim().length > 200 ||
      typeof message !== "string" || !message.trim() || message.trim().length > 12000 ||
      typeof classId !== "string" || !id(classId) ||
      !Array.isArray(recipientIds) || !recipientIds.length || recipientIds.length > 200 ||
      recipientIds.some((value) => typeof value !== "string" || !id(value))) {
    return fail(400, "A valid class, subject, message, and recipients are required.");
  }
  const uniqueRecipientIds = [...new Set(recipientIds as string[])];
  if (uniqueRecipientIds.length !== recipientIds.length) return fail(400, "Recipient IDs must not contain duplicates.");
  const teacherClassIds = await TeacherClass.find({ teacherId: getProfile(request)._id }).distinct("classId");
  if (!teacherClassIds.some((teacherClassId) => teacherClassId.toString() === classId)) {
    return fail(403, "You are not assigned to this class.");
  }
  const schoolClass = await SchoolClass.findById(classId).select("_id studentIds");
  if (!schoolClass) return fail(404, "Class not found.");
  const activeStudents = await User.find({
    _id: { $in: schoolClass.studentIds }, role: "student", status: "active", isActive: true
  }).select("_id");
  const parentIds = await ParentStudent.find({
    studentId: { $in: activeStudents.map((student) => student._id) },
    status: "active"
  }).distinct("parentId");
  const classStudentIds = new Set(activeStudents.map((student) => student._id.toString()));
  const allowedParentIds = new Set(parentIds.map((parentId) => parentId.toString()));
  const isAllowedRecipient = (recipientId: string) =>
    classStudentIds.has(recipientId) || allowedParentIds.has(recipientId);
  if (uniqueRecipientIds.some((recipientId) => !isAllowedRecipient(recipientId))) {
    return fail(403, "Recipients must be students in this class or parents linked to those students.");
  }
  const validRecipients = await User.find({
    _id: { $in: uniqueRecipientIds },
    role: { $in: ["student", "parent"] },
    status: "active",
    isActive: true,
    emailVerified: true
  }).select("_id");
  if (validRecipients.length !== uniqueRecipientIds.length) {
    return fail(403, "Recipients must be active, verified students in this class or their linked parents.");
  }
  const saved = await Message.create({
    senderId: getProfile(request)._id,
    senderRole: getProfile(request).role,
    recipientIds: validRecipients.map((recipient) => recipient._id),
    classId,
    subject: subject.trim(),
    message: message.trim(),
    messageType: "class"
  });
  await Notification.insertMany(validRecipients.map((recipient) => ({
    userId: recipient._id,
    title: subject.trim(), message: "You have a new message from your teacher.", notificationType: "message"
  })));
  response.status(201).json({ message: saved });
}));

router.get("/notifications", ...auth, allowRoles("student", "teacher", "parent"), requirePermission("notifications:read"), asyncRoute(async (request, response) => {
  response.json({ notifications: await Notification.find({ userId: getProfile(request)._id }).sort({ createdAt: -1 }).lean() });
}));

router.patch("/notifications/:id/read", ...auth, asyncRoute(async (request, response) => {
  const notificationId = routeParam(request, "id");
  if (!id(notificationId)) return fail(400, "Invalid notification ID.");
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId: getProfile(request)._id },
    { isRead: true },
    { new: true }
  );
  if (!notification) return fail(404, "Notification not found.");
  response.json({ notification });
}));

export { router as applicationRouter };
