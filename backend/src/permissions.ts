import type { Permission, UserRole } from "./types/rbac.js";

const rolePermissions: Record<UserRole, readonly Permission[]> = {
  student: [
    "dashboard:read", "profile:read:self", "profile:update:self",
    "homework:read:self", "homework:submit", "announcements:read",
    "progress:read:self", "notifications:read", "messages:read", "ai:homework", "ai:assistant"
  ],
  teacher: [
    "dashboard:read", "profile:read:self", "profile:update:self",
    "homework:read:assigned", "homework:create", "homework:update:own",
    "homework:delete:own", "submissions:read:assigned", "classes:read:assigned",
    "classes:create:own", "students:read:assigned", "announcements:read", "announcements:create:assigned",
    "students:assign:assigned", "messages:create:linked-parents", "messages:read", "ai:message:improve", "ai:assistant"
  ],
  parent: [
    "dashboard:read", "profile:read:self", "profile:update:self",
    "children:read:linked", "homework:read:linked-children", "announcements:read",
    "progress:read:linked-children", "notifications:read", "messages:read", "ai:homework", "ai:assistant"
  ],
  admin: ["users:manage", "ai:assistant"]
};

export function roleHasPermission(role: string, permission: Permission): boolean {
  return Object.prototype.hasOwnProperty.call(rolePermissions, role) &&
    rolePermissions[role as UserRole].includes(permission);
}

export function isAccountActive(status: string | undefined, isActive: boolean | undefined): boolean {
  return status === undefined ? isActive !== false : status === "active" && isActive !== false;
}

export function canTeacherEnrollStudent(
  assignedClassIds: string[],
  studentClassId: string | null | undefined,
  membershipClassIds: string[],
  destinationClassId?: string
): boolean {
  const assignedClasses = new Set(assignedClassIds);
  return (!destinationClassId || assignedClasses.has(destinationClassId)) &&
    (!studentClassId || assignedClasses.has(studentClassId)) &&
    membershipClassIds.every((classId) => assignedClasses.has(classId));
}

export function canViewMessageReadReceipt(
  messageSenderId: string,
  requestUserId: string,
  receiptUserId: string
): boolean {
  return messageSenderId === requestUserId || receiptUserId === requestUserId;
}

export interface HomeworkAccessProfile {
  id: string;
  role: string;
  classId?: string | null;
  linkedChildren?: string[];
}

export interface HomeworkAccessRecord {
  classId: string;
  teacherId: string;
  assignedStudentIds: string[];
}

export function canAccessHomework(
  profile: HomeworkAccessProfile,
  homework: HomeworkAccessRecord,
  linkedChildClassIds: string[] = []
): boolean {
  if (profile.role === "student") {
    const specificallyAssigned = homework.assignedStudentIds.includes(profile.id);
    return specificallyAssigned || (
      homework.assignedStudentIds.length === 0 && profile.classId === homework.classId
    );
  }
  if (profile.role === "parent") {
    const children = profile.linkedChildren ?? [];
    const specificallyAssigned = children.some((childId) => homework.assignedStudentIds.includes(childId));
    return specificallyAssigned || (
      homework.assignedStudentIds.length === 0 && linkedChildClassIds.includes(homework.classId)
    );
  }
  if (profile.role === "teacher") return homework.teacherId === profile.id;
  return profile.role === "admin";
}
