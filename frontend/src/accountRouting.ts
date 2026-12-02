import type { Profile } from "./types";

export function getAccountPath(profile: Profile, firebaseEmailVerified: boolean): string {
  if (profile.status === "pending") return "/pending-approval";
  if (profile.status === "rejected" || profile.status === "suspended" || !profile.isActive) return "/account-status";
  if (!profile.emailVerified || !firebaseEmailVerified) return "/verify-email";
  return profile.role === "admin" ? "/admin" : `/${profile.role}`;
}
