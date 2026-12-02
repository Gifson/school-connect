import type { Request, Response } from "express";
import * as adminService from "../services/admin.service.js";
import * as roleService from "../services/role.service.js";
import { ApiError } from "../utils/ApiError.js";

function actorId(request: Request): string {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  return request.user._id.toString();
}

function actorUid(request: Request): string {
  if (!request.firebaseIdentity) throw new ApiError(401, "Authentication is required.");
  return request.firebaseIdentity.uid;
}

function parameter(request: Request, key: string): string {
  const value = request.params[key];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function bodyObject(request: Request): Record<string, unknown> {
  if (!request.body || typeof request.body !== "object" || Array.isArray(request.body)) {
    throw new ApiError(400, "A JSON request body is required.");
  }
  return request.body;
}

export async function listUsers(request: Request, response: Response): Promise<void> {
  const users = await adminService.listAdminUsers({
    search: request.query.search,
    role: request.query.role,
    status: request.query.status
  });
  response.json({ users });
}

export async function listApprovals(_request: Request, response: Response): Promise<void> {
  response.json({ users: await adminService.listApprovals() });
}

export async function createUser(request: Request, response: Response): Promise<void> {
  const user = await adminService.createAdminUser(bodyObject(request), actorId(request));
  response.status(201).json({ user });
}

export async function approveRegistration(request: Request, response: Response): Promise<void> {
  const user = await adminService.approveRegistration(parameter(request, "id"), actorId(request));
  response.json({ user });
}

export async function rejectRegistration(request: Request, response: Response): Promise<void> {
  const user = await adminService.rejectRegistration(parameter(request, "id"), bodyObject(request).reason, actorId(request));
  response.json({ user });
}

export async function assignRole(request: Request, response: Response): Promise<void> {
  const user = await roleService.assignRole(parameter(request, "id"), bodyObject(request).role, actorUid(request), actorId(request));
  response.json({ user });
}

export async function changeStatus(request: Request, response: Response): Promise<void> {
  const user = await roleService.changeAccountStatus(parameter(request, "id"), bodyObject(request).status, actorUid(request), actorId(request));
  response.json({ user });
}

export async function linkParentStudents(request: Request, response: Response): Promise<void> {
  const body = bodyObject(request);
  const studentIds = body.studentIds ?? (typeof body.studentId === "string" ? [body.studentId] : undefined);
  const parent = await roleService.linkParentChildren(
    parameter(request, "id"),
    studentIds,
    actorId(request),
    body.relationship ?? "parent"
  );
  response.json({ user: parent });
}

export async function assignTeacherClasses(request: Request, response: Response): Promise<void> {
  const body = bodyObject(request);
  const assignments = await roleService.assignTeacherClasses(parameter(request, "id"), body.classIds, actorId(request));
  response.json({ assignments });
}

export async function updateProfile(request: Request, response: Response): Promise<void> {
  const user = await adminService.updateAdminProfile(parameter(request, "id"), bodyObject(request), actorId(request));
  response.json({ user });
}

export async function listClasses(_request: Request, response: Response): Promise<void> {
  response.json({ classes: await adminService.listAdminClasses() });
}

export async function listAudit(_request: Request, response: Response): Promise<void> {
  response.json({ audit: await adminService.listAuditHistory() });
}
