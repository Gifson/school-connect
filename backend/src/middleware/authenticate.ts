import type { NextFunction, Request, Response } from "express";
import { getFirebaseAdminAuth } from "../config/firebaseAdmin.js";
import { ApiError } from "../utils/ApiError.js";

export async function authenticate(request: Request, _response: Response, next: NextFunction): Promise<void> {
  const authorization = request.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    next(new ApiError(401, "A Firebase bearer token is required."));
    return;
  }
  const token = authorization.slice(7).trim();
  if (!token) {
    next(new ApiError(401, "A Firebase bearer token is required."));
    return;
  }
  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(token, true);
    request.firebaseIdentity = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified === true,
      authTime: decoded.auth_time
    };
    next();
  } catch (error) {
    const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "";
    if (code === "auth/user-disabled") {
      next(new ApiError(403, "This Firebase account is disabled."));
      return;
    }
    if (code.startsWith("auth/")) {
      next(new ApiError(401, "Firebase ID token is invalid, expired, or revoked."));
      return;
    }
    next(error);
  }
}
