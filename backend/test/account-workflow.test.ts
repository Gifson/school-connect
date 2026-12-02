import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPublicRegistrationState, getInitialRegistrationStatus } from "../src/services/auth.service.js";
import { getApprovedRegistrationRole } from "../src/services/role.service.js";
import { isDuplicateEmailError } from "../src/services/admin.service.js";

describe("self-registration approval policy", () => {
  it("keeps teacher and parent requests pending for either student policy", () => {
    assert.equal(getInitialRegistrationStatus("teacher", "active"), "pending");
    assert.equal(getInitialRegistrationStatus("parent", "active"), "pending");
    assert.equal(getInitialRegistrationStatus("teacher", "pending"), "pending");
    assert.equal(getInitialRegistrationStatus("parent", "pending"), "pending");
  });

  it("applies the configured school admission policy only to student requests", () => {
    assert.equal(getInitialRegistrationStatus("student", "pending"), "pending");
    assert.equal(getInitialRegistrationStatus("student", "active"), "active");
    assert.throws(() => getInitialRegistrationStatus("student", "invalid"));
  });

  it("keeps the authoritative public role restricted to student and rejects admin requests", () => {
    assert.deepEqual(buildPublicRegistrationState("teacher"), {
      role: "student",
      requestedRole: "teacher",
      status: "pending",
      isActive: false
    });
    assert.throws(() => buildPublicRegistrationState("admin"), { status: 400 });
  });

  it("only approves a requested primary role and recognizes duplicate identity conflicts", () => {
    assert.equal(getApprovedRegistrationRole("teacher"), "teacher");
    assert.throws(() => getApprovedRegistrationRole("admin"), { status: 400 });
    assert.equal(isDuplicateEmailError({ code: "auth/email-already-exists" }), true);
    assert.equal(isDuplicateEmailError({ code: 11000 }), true);
    assert.equal(isDuplicateEmailError({ code: "auth/invalid-email" }), false);
  });
});
