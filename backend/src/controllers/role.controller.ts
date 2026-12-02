import type { Request, Response } from "express";
import * as roleService from "../services/role.service.js";
import { ApiError } from "../utils/ApiError.js";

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

export async function updateRelationships(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  const user = await roleService.updateRelationships(parameter(request, "id"), bodyObject(request), request.user._id.toString());
  response.json({ user });
}

export async function createClass(request: Request, response: Response): Promise<void> {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  const { className, section, academicYear, teacherIds, studentIds } = bodyObject(request);
  if (typeof className !== "string" || !className.trim() || typeof section !== "string" || !section.trim() ||
      typeof academicYear !== "string" || !academicYear.trim() || !Array.isArray(teacherIds) || !Array.isArray(studentIds) ||
      [...teacherIds, ...studentIds].some((id) => typeof id !== "string")) {
    throw new ApiError(400, "Class name, section, academic year, and valid teacher/student ID lists are required.");
  }
  const schoolClass = await roleService.createClass({
    className,
    section,
    academicYear,
    teacherIds: teacherIds as string[],
    studentIds: studentIds as string[],
    assignedBy: request.user._id.toString()
  });
  response.status(201).json({ class: schoolClass });
}
