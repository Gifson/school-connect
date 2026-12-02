import type { Request, Response } from "express";
import * as authService from "../services/auth.service.js";
import { ApiError } from "../utils/ApiError.js";

export async function syncProfile(request: Request, response: Response): Promise<void> {
  const identity = request.firebaseIdentity;
  if (!identity) throw new ApiError(401, "Authentication is required.");
  const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? request.body : {};
  const user = await authService.syncProfile(
    identity.uid,
    body.fullName,
    body.profileImage,
    body.requestedRole,
    body.phone,
    identity.authTime
  );
  response.json({ user });
}

export async function getCurrentProfile(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  response.json({ user: request.user });
}

export async function updateCurrentProfile(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  if (!request.body || typeof request.body !== "object" || Array.isArray(request.body)) {
    throw new ApiError(400, "A profile update object is required.");
  }
  const user = await authService.updateOwnProfile(request.user._id.toString(), request.body);
  response.json({ user });
}

export async function recordPresence(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  const lastSeenAt = new Date();
  await authService.recordPresence(request.user._id.toString(), lastSeenAt);
  response.json({ lastSeenAt });
}
