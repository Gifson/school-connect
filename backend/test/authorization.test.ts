import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request, Response } from "express";
import { Types } from "mongoose";
import { requirePermission, requireRole } from "../src/middleware/authorize.js";
import type { UserProfile } from "../src/models.js";
import { ApiError } from "../src/utils/ApiError.js";

const student: UserProfile = {
  _id: new Types.ObjectId(),
  firebaseUid: "student-uid",
  fullName: "Student",
  email: "student@example.test",
  role: "student",
  status: "active",
  emailVerified: true,
  linkedChildren: [],
  isActive: true
};

function runMiddleware(
  middleware: (request: Request, response: Response, next: (error?: unknown) => void) => void,
  user?: UserProfile
): Promise<unknown> {
  const request = (user ? { user } : {}) as Request;
  return new Promise((resolve) => middleware(request, {} as Response, resolve));
}

describe("authorization middleware", () => {
  it("allows matching roles and denies mismatches or missing profiles", async () => {
    assert.equal(await runMiddleware(requireRole("student"), student), undefined);
    assert.ok(await runMiddleware(requireRole("teacher"), student) instanceof ApiError);
    assert.ok(await runMiddleware(requireRole("student")) instanceof ApiError);
  });

  it("checks permissions independently from route role checks", async () => {
    assert.equal(await runMiddleware(requirePermission("homework:read:self"), student), undefined);
    const error = await runMiddleware(requirePermission("homework:create"), student);
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 403);
  });
});
