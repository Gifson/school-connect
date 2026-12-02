import { getFirebaseAdminAuth } from "../config/firebaseAdmin.js";
import { AdminAuditLog, SchoolClass, User } from "../models.js";
import { Types } from "mongoose";
import type { RegistrationRole, UserRole } from "../types/rbac.js";
import { ApiError } from "../utils/ApiError.js";
import { recordAdminAction } from "./audit.service.js";
import { assertInvitationEmailConfigured, sendInvitationEmail } from "./email.service.js";
import * as roleService from "./role.service.js";

const publicRoles: readonly RegistrationRole[] = ["student", "teacher", "parent"];
const accountRoles: readonly UserRole[] = ["student", "teacher", "parent", "admin"];
const accountStatuses = ["pending", "active", "rejected", "suspended"] as const;

export function isDuplicateEmailError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error.code === "auth/email-already-exists" || error.code === 11000);
}

function invitationContinueUrl(): string {
  const url = process.env.AUTH_ACTION_CONTINUE_URL ?? `${process.env.CLIENT_URL}/login`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
      throw new Error("AUTH_ACTION_CONTINUE_URL must use HTTPS outside localhost.");
    }
    return url;
  } catch {
    throw new ApiError(500, "AUTH_ACTION_CONTINUE_URL must be a valid HTTPS URL.");
  }
}

export async function createAdminUser(
  input: Record<string, unknown>,
  actorId: string
) {
  const { fullName, email, role, phone } = input;
  if (typeof fullName !== "string" || !fullName.trim() || fullName.trim().length > 120 ||
      typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof role !== "string" || !publicRoles.includes(role as RegistrationRole) ||
      (phone !== undefined && (typeof phone !== "string" || phone.trim().length > 32))) {
    throw new ApiError(400, "A valid name, email, student/teacher/parent role, and optional phone number are required.");
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) throw new ApiError(409, "An account already uses this email address.");
  assertInvitationEmailConfigured();
  const continueUrl = invitationContinueUrl();
  const auth = getFirebaseAdminAuth();
  let firebaseUser;
  try {
    firebaseUser = await auth.createUser({
      email: normalizedEmail,
      displayName: fullName.trim(),
      emailVerified: false
    });
  } catch (error) {
    if (isDuplicateEmailError(error)) throw new ApiError(409, "A Firebase account already uses this email address.");
    throw error;
  }

  let profileId: string | undefined;
  let profileObject: Record<string, unknown> | undefined;
  try {
    const profile = await User.create({
      firebaseUid: firebaseUser.uid,
      fullName: fullName.trim(),
      email: normalizedEmail,
      phone: typeof phone === "string" && phone.trim() ? phone.trim() : undefined,
      role,
      requestedRole: role,
      status: "active",
      isActive: true,
      emailVerified: false,
      createdBy: actorId
    });
    profileId = profile._id.toString();
    profileObject = profile.toObject();
    const actionSettings = { url: continueUrl, handleCodeInApp: false };
    const [passwordSetupLink, emailVerificationLink] = await Promise.all([
      auth.generatePasswordResetLink(normalizedEmail, actionSettings),
      auth.generateEmailVerificationLink(normalizedEmail, actionSettings)
    ]);
    await sendInvitationEmail({
      to: normalizedEmail,
      fullName: fullName.trim(),
      passwordSetupLink,
      emailVerificationLink
    });
  } catch (error) {
    const cleanupErrors: unknown[] = [];
    if (profileId) {
      try {
        await User.deleteOne({ _id: profileId });
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    try {
      await auth.deleteUser(firebaseUser.uid);
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError);
    }
    if (cleanupErrors.length) {
      throw new AggregateError([error, ...cleanupErrors], "Invitation failed and account cleanup was incomplete.");
    }
    throw error;
  }
  if (!profileId || !profileObject) throw new ApiError(500, "The invited user profile was not created.");
  await recordAdminAction(actorId, "user.invited", profileId, { email: normalizedEmail, role });
  return profileObject;
}

export async function listAdminUsers(filters: {
  search?: unknown;
  role?: unknown;
  status?: unknown;
}) {
  const conditions: Record<string, unknown>[] = [];
  if (filters.role && filters.role !== "all") {
    if (typeof filters.role !== "string" || !accountRoles.includes(filters.role as UserRole)) {
      throw new ApiError(400, "Invalid role filter.");
    }
    conditions.push({ $or: [
      { role: filters.role, requestedRole: { $in: [null, filters.role] } },
      { requestedRole: filters.role }
    ] });
  }
  if (filters.status && filters.status !== "all") {
    if (typeof filters.status !== "string" || !accountStatuses.includes(filters.status as typeof accountStatuses[number])) {
      throw new ApiError(400, "Invalid account status filter.");
    }
    conditions.push({ status: filters.status });
  }
  if (filters.search !== undefined && filters.search !== "") {
    if (typeof filters.search !== "string" || filters.search.trim().length > 100) {
      throw new ApiError(400, "Search text must be 100 characters or fewer.");
    }
    const escapedSearch = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    conditions.push({ $or: [
      { fullName: { $regex: escapedSearch, $options: "i" } },
      { email: { $regex: escapedSearch, $options: "i" } }
    ] });
  }
  const query = conditions.length ? { $and: conditions } : {};
  return User.find(query)
    .select("_id firebaseUid fullName email phone profileImage role requestedRole status isActive emailVerified classId linkedChildren createdBy approvedBy approvedAt rejectionReason createdAt updatedAt")
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();
}

export function listApprovals() {
  return User.find({ status: "pending" })
    .select("_id fullName email phone role requestedRole status emailVerified createdAt")
    .sort({ createdAt: 1 })
    .limit(500)
    .lean();
}

export async function updateAdminProfile(userId: string, input: Record<string, unknown>, actorId: string) {
  if (!Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID.");
  const update: { fullName?: string; phone?: string; profileImage?: string } = {};
  if ("fullName" in input) {
    if (typeof input.fullName !== "string" || !input.fullName.trim() || input.fullName.trim().length > 120) {
      throw new ApiError(400, "Full name must be between 1 and 120 characters.");
    }
    update.fullName = input.fullName.trim();
  }
  if ("phone" in input) {
    if (typeof input.phone !== "string" || input.phone.trim().length > 32) {
      throw new ApiError(400, "Phone number must be 32 characters or fewer.");
    }
    update.phone = input.phone.trim();
  }
  if ("profileImage" in input) {
    if (typeof input.profileImage !== "string" || input.profileImage.length > 2048) {
      throw new ApiError(400, "Profile image must be a valid URL string.");
    }
    if (input.profileImage.trim()) {
      try {
        const imageUrl = new URL(input.profileImage);
        if (imageUrl.protocol !== "https:" && imageUrl.protocol !== "http:") throw new Error("invalid protocol");
      } catch {
        throw new ApiError(400, "Profile image must be a valid HTTP or HTTPS URL.");
      }
    }
    update.profileImage = input.profileImage.trim();
  }
  if (!Object.keys(update).length) throw new ApiError(400, "No supported profile fields were provided.");
  const user = await User.findByIdAndUpdate(userId, { $set: update }, { new: true, runValidators: true });
  if (!user) throw new ApiError(404, "User not found.");
  await recordAdminAction(actorId, "user.profile_updated", userId, { fields: Object.keys(update) });
  return user.toObject();
}

export async function listAuditHistory() {
  return AdminAuditLog.find()
    .sort({ createdAt: -1 })
    .limit(200)
    .populate("actorId", "fullName email")
    .populate("targetId", "fullName email")
    .lean();
}

export function listAdminClasses() {
  return SchoolClass.find().select("_id className section academicYear teacherIds").sort({ className: 1, section: 1 }).lean();
}

export async function approveRegistration(userId: string, actorId: string) {
  return roleService.approveRegistration(userId, actorId);
}

export async function rejectRegistration(userId: string, reason: unknown, actorId: string) {
  return roleService.rejectRegistration(userId, reason, actorId);
}
