import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { requireActiveUser, requirePermission, requireRole, requireVerifiedEmail } from "../middleware/authorize.js";
import type { UserRole } from "../types/rbac.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import * as controller from "../controllers/rbac.controller.js";

const router = Router();
const protect = (role: UserRole, permission: Parameters<typeof requirePermission>[number]) =>
  [authenticate, requireActiveUser, requireVerifiedEmail, requireRole(role), requirePermission(permission)] as const;

router.get("/student/dashboard", ...protect("student", "dashboard:read"), asyncHandler(controller.studentDashboard));
router.get("/student/homework", ...protect("student", "homework:read:self"), asyncHandler(controller.studentHomework));
router.get("/student/announcements", ...protect("student", "announcements:read"), asyncHandler(controller.studentAnnouncements));
router.get("/student/progress", ...protect("student", "progress:read:self"), asyncHandler(controller.studentProgress));

router.get("/teacher/dashboard", ...protect("teacher", "dashboard:read"), asyncHandler(controller.teacherDashboard));
router.get("/teacher/classes", ...protect("teacher", "classes:read:assigned"), asyncHandler(controller.teacherClasses));
router.post("/teacher/classes", ...protect("teacher", "classes:create:own"), asyncHandler(controller.createTeacherClass));
router.post("/teacher/classes/:id/students", ...protect("teacher", "students:assign:assigned"), asyncHandler(controller.enrollTeacherStudents));
router.get("/teacher/students/eligible", ...protect("teacher", "students:read:assigned"), asyncHandler(controller.eligibleTeacherStudents));
router.get("/teacher/students", ...protect("teacher", "students:read:assigned"), asyncHandler(controller.teacherStudents));
router.get("/teacher/homework", ...protect("teacher", "homework:read:assigned"), asyncHandler(controller.teacherHomework));
router.post("/teacher/homework", ...protect("teacher", "homework:create"), asyncHandler(controller.createTeacherHomework));
router.patch("/teacher/homework/:id", ...protect("teacher", "homework:update:own"), asyncHandler(controller.updateTeacherHomework));
router.delete("/teacher/homework/:id", ...protect("teacher", "homework:delete:own"), asyncHandler(controller.deleteTeacherHomework));
router.get("/teacher/submissions", ...protect("teacher", "submissions:read:assigned"), asyncHandler(controller.teacherSubmissions));
router.get("/teacher/announcements", ...protect("teacher", "announcements:read"), asyncHandler(controller.teacherAnnouncements));
router.post("/teacher/announcements", ...protect("teacher", "announcements:create:assigned"), asyncHandler(controller.createTeacherAnnouncement));

router.get("/parent/dashboard", ...protect("parent", "dashboard:read"), asyncHandler(controller.parentDashboard));
router.get("/parent/children", ...protect("parent", "children:read:linked"), asyncHandler(controller.parentChildren));
router.get("/parent/children/:studentId/homework", ...protect("parent", "homework:read:linked-children"), asyncHandler(controller.parentChildHomework));
router.get("/parent/children/:studentId/progress", ...protect("parent", "progress:read:linked-children"), asyncHandler(controller.parentChildProgress));
router.get("/parent/announcements", ...protect("parent", "announcements:read"), asyncHandler(controller.parentAnnouncements));

export { router as rbacRouter };
