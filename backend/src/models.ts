import mongoose, { Schema, Types } from "mongoose";
import type { AccountStatus, RegistrationRole, UserRole } from "./types/rbac.js";

export interface UserProfile {
  _id: Types.ObjectId;
  firebaseUid: string;
  fullName: string;
  email: string;
  role: UserRole;
  requestedRole?: RegistrationRole | null;
  status: AccountStatus;
  emailVerified: boolean;
  createdBy?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  rejectionReason?: string | null;
  classId?: Types.ObjectId | null;
  linkedChildren: Types.ObjectId[];
  isActive: boolean;
  profileImage?: string | null;
  phone?: string | null;
  lastLoginAt?: Date | null;
  lastSeenAt?: Date | null;
}

const userSchema = new Schema(
  {
    firebaseUid: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    role: { type: String, enum: ["student", "teacher", "parent", "admin"], default: "student", required: true, index: true },
    requestedRole: { type: String, enum: ["student", "teacher", "parent"] },
    status: { type: String, enum: ["active", "pending", "rejected", "suspended"], default: "active", required: true, index: true },
    emailVerified: { type: Boolean, default: false, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    rejectionReason: { type: String, maxlength: 500 },
    profileImage: String,
    phone: String,
    lastLoginAt: Date,
    lastSeenAt: Date,
    classId: { type: Schema.Types.ObjectId, ref: "Class" },
    linkedChildren: [{ type: Schema.Types.ObjectId, ref: "User" }],
    isActive: { type: Boolean, default: true, index: true }
  },
  { timestamps: true, collection: "users" }
);
userSchema.index({ role: 1, status: 1 });
userSchema.index({ status: 1, requestedRole: 1, createdAt: -1 });

const classSchema = new Schema(
  {
    className: { type: String, required: true, trim: true },
    section: { type: String, required: true, trim: true },
    academicYear: { type: String, required: true },
    teacherIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    studentIds: [{ type: Schema.Types.ObjectId, ref: "User" }]
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "classes" }
);

const homeworkSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    subject: { type: String, required: true, trim: true },
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true, index: true },
    assignedStudentIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    dueDate: { type: Date, required: true },
    status: { type: String, enum: ["assigned", "completed"], default: "assigned" }
  },
  { timestamps: true, collection: "homework" }
);
homeworkSchema.index({ classId: 1, dueDate: 1 });

const submissionSchema = new Schema(
  {
    homeworkId: { type: Schema.Types.ObjectId, ref: "Homework", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    submissionStatus: { type: String, enum: ["pending", "submitted", "complete"], default: "pending" },
    submittedAt: Date,
    remarks: String
  },
  { timestamps: true, collection: "homeworkSubmissions" }
);
submissionSchema.index({ homeworkId: 1, studentId: 1 }, { unique: true });

const messageSchema = new Schema(
  {
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    senderRole: { type: String, required: true },
    recipientIds: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    classId: { type: Schema.Types.ObjectId, ref: "Class" },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    messageType: { type: String, default: "direct" },
    status: { type: String, default: "sent" }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "messages" }
);
messageSchema.index({ recipientIds: 1, createdAt: -1 });

const messageReadReceiptSchema = new Schema(
  {
    messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    readAt: { type: Date, required: true, default: Date.now }
  },
  { timestamps: false, collection: "messageReadReceipts" }
);
messageReadReceiptSchema.index({ messageId: 1, userId: 1 }, { unique: true });

const announcementSchema = new Schema(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    targetClassIds: [{ type: Schema.Types.ObjectId, ref: "Class" }],
    targetParentIds: [{ type: Schema.Types.ObjectId, ref: "User" }]
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "announcements" }
);

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    notificationType: { type: String, required: true },
    isRead: { type: Boolean, default: false }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "notifications" }
);

const aiConversationMessageSchema = new Schema(
  {
    sender: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 16000 },
    action: { type: String, maxlength: 48 },
    createdAt: { type: Date, required: true, default: Date.now }
  },
  { _id: false }
);

const aiContextReferenceSchema = new Schema(
  {
    kind: { type: String, enum: ["homework", "class", "child", "announcement", "message"], required: true },
    id: { type: String, required: true }
  },
  { _id: false }
);

const aiConversationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    userRole: { type: String, enum: ["student", "teacher", "parent", "admin"] },
    provider: { type: String, enum: ["gemini", "nemotron"], default: "gemini" },
    title: { type: String, trim: true, maxlength: 120 },
    messages: { type: [aiConversationMessageSchema], default: [] },
    contextRefs: { type: [aiContextReferenceSchema], default: [] },
    question: { type: String, maxlength: 16000 },
    response: { type: String, maxlength: 16000 }
  },
  { timestamps: true, collection: "aiConversations" }
);
aiConversationSchema.index({ userId: 1, updatedAt: -1, _id: -1 });
aiConversationSchema.index({ userId: 1, _id: -1 });

const parentStudentSchema = new Schema(
  {
    parentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    relationship: { type: String, required: true, trim: true, maxlength: 40, default: "parent" },
    status: { type: String, enum: ["active", "pending", "rejected"], default: "active", required: true, index: true },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User" },
    verifiedAt: Date
  },
  { timestamps: true, collection: "parentStudents" }
);
parentStudentSchema.index({ parentId: 1, studentId: 1 }, { unique: true });

const teacherClassSchema = new Schema(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true, index: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User" },
    assignedAt: { type: Date, required: true, default: Date.now }
  },
  { timestamps: true, collection: "teacherClasses" }
);
teacherClassSchema.index({ teacherId: 1, classId: 1 }, { unique: true });

const adminAuditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    action: { type: String, required: true, index: true },
    details: { type: Schema.Types.Mixed, default: {} }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "adminAuditLogs" }
);
adminAuditLogSchema.index({ createdAt: -1 });

export const User = mongoose.model("User", userSchema);
export const SchoolClass = mongoose.model("Class", classSchema);
export const Homework = mongoose.model("Homework", homeworkSchema);
export const HomeworkSubmission = mongoose.model("HomeworkSubmission", submissionSchema);
export const Message = mongoose.model("Message", messageSchema);
export const MessageReadReceipt = mongoose.model("MessageReadReceipt", messageReadReceiptSchema);
export const Announcement = mongoose.model("Announcement", announcementSchema);
export const Notification = mongoose.model("Notification", notificationSchema);
export const AiConversation = mongoose.model("AiConversation", aiConversationSchema);
export const ParentStudent = mongoose.model("ParentStudent", parentStudentSchema);
export const TeacherClass = mongoose.model("TeacherClass", teacherClassSchema);
export const AdminAuditLog = mongoose.model("AdminAuditLog", adminAuditLogSchema);
