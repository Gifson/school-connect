import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canAccessHomework,
  canTeacherEnrollStudent,
  canViewMessageReadReceipt,
  isAccountActive,
  roleHasPermission
} from "../src/permissions.js";

const homework = {
  classId: "class-a",
  teacherId: "teacher-a",
  assignedStudentIds: ["student-a"]
};

describe("homework access", () => {
  it("allows an individually assigned student and denies classmates", () => {
    assert.equal(canAccessHomework({ id: "student-a", role: "student", classId: "class-a" }, homework), true);
    assert.equal(canAccessHomework({ id: "student-b", role: "student", classId: "class-a" }, homework), false);
  });

  describe("teacher student enrollment", () => {
    it("allows only unassigned students or students already in the teacher's own sections", () => {
      assert.equal(canTeacherEnrollStudent(["class-a", "class-b"], null, [], "class-a"), true);
      assert.equal(canTeacherEnrollStudent(["class-a", "class-b"], "class-b", ["class-b"], "class-a"), true);
      assert.equal(canTeacherEnrollStudent(["class-a"], "other-class", ["other-class"], "class-a"), false);
      assert.equal(canTeacherEnrollStudent(["class-a"], null, ["other-class"], "class-a"), false);
      assert.equal(canTeacherEnrollStudent(["class-a"], null, [], "other-class"), false);
    });
  });

  describe("message read receipt visibility", () => {
    it("allows only the message sender or the specific recipient to view a receipt", () => {
      assert.equal(canViewMessageReadReceipt("teacher-a", "teacher-a", "student-a"), true);
      assert.equal(canViewMessageReadReceipt("teacher-a", "student-a", "student-a"), true);
      assert.equal(canViewMessageReadReceipt("teacher-a", "student-b", "student-a"), false);
    });
  });

  describe("role permissions", () => {
    it("grants only each primary role's defined operations", () => {
      assert.equal(roleHasPermission("student", "homework:read:self"), true);
      assert.equal(roleHasPermission("student", "ai:assistant"), true);
      assert.equal(roleHasPermission("student", "homework:create"), false);
      assert.equal(roleHasPermission("student", "classes:create:own"), false);
      assert.equal(roleHasPermission("student", "students:assign:assigned"), false);
      assert.equal(roleHasPermission("teacher", "homework:create"), true);
      assert.equal(roleHasPermission("teacher", "ai:assistant"), true);
      assert.equal(roleHasPermission("teacher", "classes:create:own"), true);
      assert.equal(roleHasPermission("teacher", "students:assign:assigned"), true);
      assert.equal(roleHasPermission("teacher", "children:read:linked"), false);
      assert.equal(roleHasPermission("parent", "children:read:linked"), true);
      assert.equal(roleHasPermission("parent", "ai:assistant"), true);
      assert.equal(roleHasPermission("parent", "homework:delete:own"), false);
      assert.equal(roleHasPermission("admin", "users:manage"), true);
      assert.equal(roleHasPermission("admin", "ai:assistant"), true);
      assert.equal(roleHasPermission("admin", "homework:create"), false);
      assert.equal(roleHasPermission("admin", "classes:create:own"), false);
      assert.equal(roleHasPermission("admin", "students:assign:assigned"), false);
      assert.equal(roleHasPermission("__proto__", "users:manage"), false);
    });

    it("rejects pending and suspended accounts while preserving legacy active profiles", () => {
      assert.equal(isAccountActive("active", true), true);
      assert.equal(isAccountActive("pending", true), false);
      assert.equal(isAccountActive("rejected", true), false);
      assert.equal(isAccountActive("suspended", true), false);
      assert.equal(isAccountActive(undefined, true), true);
      assert.equal(isAccountActive(undefined, false), false);
    });
  });

  it("allows class members only when homework is assigned to the whole class", () => {
    assert.equal(canAccessHomework(
      { id: "student-b", role: "student", classId: "class-a" },
      { ...homework, assignedStudentIds: [] }
    ), true);
    assert.equal(canAccessHomework(
      { id: "student-b", role: "student", classId: "class-b" },
      { ...homework, assignedStudentIds: [] }
    ), false);
  });

  it("limits parents to linked children's assignments or class-wide work", () => {
    const parent = { id: "parent-a", role: "parent", linkedChildren: ["student-a"] };
    assert.equal(canAccessHomework(parent, homework), true);
    assert.equal(canAccessHomework({ ...parent, linkedChildren: ["student-b"] }, homework), false);
    assert.equal(canAccessHomework(
      { ...parent, linkedChildren: ["student-b"] },
      { ...homework, assignedStudentIds: [] },
      ["class-a"]
    ), true);
  });
});
