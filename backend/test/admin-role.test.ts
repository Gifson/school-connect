import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Types } from "mongoose";
import { updateOwnProfile } from "../src/services/auth.service.js";
import { assignRole } from "../src/services/role.service.js";

describe("privileged profile changes", () => {
  it("rejects role and Firebase identity changes through self-service profile updates", async () => {
    const userId = new Types.ObjectId().toString();
    await assert.rejects(
      updateOwnProfile(userId, { role: "teacher" }),
      (error: unknown) => error instanceof Error && "status" in error && error.status === 400
    );
    await assert.rejects(
      updateOwnProfile(userId, { firebaseUid: "another-user" }),
      (error: unknown) => error instanceof Error && "status" in error && error.status === 400
    );
  });

  it("does not allow the admin role to be assigned through the role API", async () => {
    const userId = new Types.ObjectId().toString();
    await assert.rejects(
      assignRole(userId, "admin", "authorized-admin"),
      (error: unknown) => error instanceof Error && "status" in error && error.status === 400
    );
  });
});
