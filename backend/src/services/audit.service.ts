import { Types } from "mongoose";
import { AdminAuditLog } from "../models.js";
import { ApiError } from "../utils/ApiError.js";

export async function recordAdminAction(
  actorId: string,
  action: string,
  targetId?: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  if (!Types.ObjectId.isValid(actorId)) throw new ApiError(500, "Admin audit actor is invalid.");
  await AdminAuditLog.create({
    actorId,
    ...(targetId && Types.ObjectId.isValid(targetId) ? { targetId } : {}),
    action,
    details
  });
}
