import type { NextFunction, Request, Response } from "express";
import { findByFirebaseUid } from "../repositories/user.repository.js";
import { isAccountActive, roleHasPermission } from "../permissions.js";
import type { Permission, UserRole } from "../types/rbac.js";
import { ApiError } from "../utils/ApiError.js";

export async function requireActiveUser(request: Request, _response: Response, next: NextFunction): Promise<void> {
  const identity = request.firebaseIdentity;
  if (!identity) {
    next(new ApiError(401, "Authentication is required."));
    return;
  }
  try {
    const user = await findByFirebaseUid(identity.uid);
    if (!user) {
      next(new ApiError(403, "An application profile is required."));
      return;
    }
    if (!isAccountActive(user.status, user.isActive)) {
      next(new ApiError(403, "This account is not active."));
      return;
    }
    request.user = user.toObject();
    next();
  } catch (error) {
    next(error);
  }
}

export function requireVerifiedEmail(request: Request, _response: Response, next: NextFunction): void {
  if (!request.firebaseIdentity?.emailVerified || !request.user?.emailVerified) {
    next(new ApiError(403, "A verified email address is required."));
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.user) {
      next(new ApiError(401, "Authentication is required."));
      return;
    }
    if (!roles.includes(request.user.role)) {
      next(new ApiError(403, "Your role is not permitted to access this resource."));
      return;
    }
    next();
  };
}

export function requirePermission(...permissions: Permission[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.user) {
      next(new ApiError(401, "Authentication is required."));
      return;
    }
    if (!permissions.some((permission) => roleHasPermission(request.user!.role, permission))) {
      next(new ApiError(403, "Your role does not have the required permission."));
      return;
    }
    next();
  };
}

const schoolAdminUids = new Set(
  (process.env.SCHOOL_ADMIN_UIDS ?? "").split(",").map((uid) => uid.trim()).filter(Boolean)
);

export function requireSchoolAdmin(request: Request, _response: Response, next: NextFunction): void {
  if (!request.user || request.user.role !== "admin" || !request.firebaseIdentity ||
      !schoolAdminUids.has(request.firebaseIdentity.uid)) {
    next(new ApiError(403, "School administrator access is required."));
    return;
  }
  next();
}
