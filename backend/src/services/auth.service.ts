import { getFirebaseAdminAuth } from "../config/firebaseAdmin.js";
import type { UserProfile } from "../models.js";
import * as userRepository from "../repositories/user.repository.js";
import type { RegistrationRole } from "../types/rbac.js";
import { ApiError } from "../utils/ApiError.js";

const registrationRoles: readonly RegistrationRole[] = ["student", "teacher", "parent"];

export function getInitialRegistrationStatus(
  requestedRole: RegistrationRole,
  studentPolicy = process.env.STUDENT_REGISTRATION_POLICY ?? "pending"
): "active" | "pending" {
  if (studentPolicy !== "active" && studentPolicy !== "pending") {
    throw new Error("STUDENT_REGISTRATION_POLICY must be either active or pending.");
  }
  return requestedRole === "student" ? studentPolicy : "pending";
}

export function buildPublicRegistrationState(
  requestedRole: unknown,
  studentPolicy = process.env.STUDENT_REGISTRATION_POLICY ?? "pending"
): { role: "student"; requestedRole: RegistrationRole; status: "active" | "pending"; isActive: boolean } {
  if (typeof requestedRole !== "string" || !registrationRoles.includes(requestedRole as RegistrationRole)) {
    throw new ApiError(400, "Choose student, teacher, or parent as the requested account type.");
  }
  const status = getInitialRegistrationStatus(requestedRole as RegistrationRole, studentPolicy);
  return {
    role: "student",
    requestedRole: requestedRole as RegistrationRole,
    status,
    isActive: status === "active"
  };
}

export async function syncProfile(
  firebaseUid: string,
  requestedName: unknown,
  requestedImage: unknown,
  requestedRole: unknown = "student",
  requestedPhone?: unknown,
  authTime?: number
): Promise<UserProfile> {
  const firebaseUser = await getFirebaseAdminAuth().getUser(firebaseUid);
  const existingUser = await userRepository.findByFirebaseUid(firebaseUid);
  const registrationState = existingUser
    ? {
      requestedRole: existingUser.requestedRole ?? (existingUser.role === "admin" ? "student" : existingUser.role),
      status: existingUser.status
    }
    : buildPublicRegistrationState(requestedRole);
  const accountRole = registrationState.requestedRole;
  if (!existingUser && requestedPhone !== undefined &&
      (typeof requestedPhone !== "string" || requestedPhone.trim().length > 32)) {
    throw new ApiError(400, "Phone number must be a string no longer than 32 characters.");
  }
  const fullName = typeof requestedName === "string" && requestedName.trim()
    ? requestedName.trim()
    : firebaseUser.displayName?.trim();
  if (!fullName) throw new ApiError(400, "A full name is required.");
  let user;
  try {
    user = await userRepository.syncFirebaseProfile({
      firebaseUid,
      email: firebaseUser.email ?? "",
      emailVerified: firebaseUser.emailVerified,
      fullName,
      requestedRole: accountRole,
      initialStatus: registrationState.status,
      authTime,
      ...(!existingUser && typeof requestedPhone === "string" && requestedPhone.trim()
        ? { phone: requestedPhone.trim() }
        : {}),
      profileImage: typeof requestedImage === "string" ? requestedImage : firebaseUser.photoURL ?? undefined
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      throw new ApiError(409, "This email address is already associated with a school profile.");
    }
    throw error;
  }
  return user.toObject() as UserProfile;
}

export async function recordPresence(userId: string, lastSeenAt = new Date()): Promise<void> {
  await userRepository.updateLastSeen(userId, lastSeenAt);
}

export async function updateOwnProfile(
  userId: string,
  body: Record<string, unknown>
): Promise<UserProfile> {
  if ("role" in body || "firebaseUid" in body || "status" in body || "email" in body || "classId" in body || "linkedChildren" in body) {
    throw new ApiError(400, "Identity, role, account status, and relationships cannot be changed through this endpoint.");
  }
  const update: { fullName?: string; phone?: string; profileImage?: string } = {};
  if ("fullName" in body) {
    if (typeof body.fullName !== "string" || !body.fullName.trim() || body.fullName.trim().length > 120) {
      throw new ApiError(400, "A valid full name of no more than 120 characters is required.");
    }
    update.fullName = body.fullName.trim();
  }
  if ("phone" in body) {
    if (typeof body.phone !== "string" || body.phone.trim().length > 32) {
      throw new ApiError(400, "A valid phone number of no more than 32 characters is required.");
    }
    update.phone = body.phone.trim();
  }
  if ("profileImage" in body) {
    if (typeof body.profileImage !== "string" || body.profileImage.trim().length > 2048) {
      throw new ApiError(400, "A valid profile image URL is required.");
    }
    const profileImage = body.profileImage.trim();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(profileImage);
    } catch {
      throw new ApiError(400, "A valid profile image URL is required.");
    }
    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new ApiError(400, "Profile image URLs must use HTTP or HTTPS.");
    }
    update.profileImage = profileImage;
  }
  if (!Object.keys(update).length) throw new ApiError(400, "No supported profile fields were provided.");
  const user = await userRepository.updateOwnProfile(userId, update);
  if (!user) throw new ApiError(404, "User profile not found.");
  return user.toObject() as UserProfile;
}
