import { User } from "../models.js";
import type { AccountStatus, RegistrationRole } from "../types/rbac.js";

export function findByFirebaseUid(firebaseUid: string) {
  return User.findOne({ firebaseUid });
}

export function findById(userId: string) {
  return User.findById(userId);
}

export function listUserSummaries() {
  return User.find()
    .select("_id firebaseUid fullName email role status emailVerified classId linkedChildren")
    .sort({ fullName: 1 })
    .limit(200)
    .lean();
}

export async function syncFirebaseProfile(input: {
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  requestedRole: RegistrationRole;
  initialStatus: AccountStatus;
  authTime?: number;
  phone?: string;
  profileImage?: string;
}) {
  const filter = { firebaseUid: input.firebaseUid };
  const update = {
      $setOnInsert: {
        firebaseUid: input.firebaseUid,
        role: "student",
        requestedRole: input.requestedRole,
        status: input.initialStatus,
        isActive: input.initialStatus === "active",
        ...(input.phone ? { phone: input.phone } : {})
      },
      $set: {
        email: input.email,
        emailVerified: input.emailVerified,
        fullName: input.fullName,
        ...(input.profileImage ? { profileImage: input.profileImage } : {})
      },
      ...(Number.isFinite(input.authTime) && input.authTime! > 0
        ? { $max: { lastLoginAt: new Date(input.authTime! * 1000) } }
        : {})
  };
  try {
    return await User.findOneAndUpdate(
      filter,
      update,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    const duplicateKey = typeof error === "object" && error !== null && "code" in error && error.code === 11000;
    if (!duplicateKey) throw error;
    const existing = await User.findOneAndUpdate(
      filter,
      { $set: update.$set },
      { new: true, runValidators: true }
    );
    if (!existing) throw error;
    return existing;
  }
}

export function updateLastSeen(userId: string, lastSeenAt: Date) {
  return User.updateOne({ _id: userId }, { $max: { lastSeenAt } });
}

export function updateOwnProfile(
  userId: string,
  update: { fullName?: string; phone?: string; profileImage?: string }
) {
  return User.findByIdAndUpdate(userId, { $set: update }, { new: true, runValidators: true });
}

export function updateStatus(userId: string, status: AccountStatus) {
  return User.findByIdAndUpdate(
    userId,
    { $set: { status, isActive: status === "active" } },
    { new: true, runValidators: true }
  );
}
