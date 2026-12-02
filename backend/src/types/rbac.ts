export type UserRole = "student" | "teacher" | "parent" | "admin";
export type RegistrationRole = Exclude<UserRole, "admin">;
export type AccountStatus = "active" | "pending" | "rejected" | "suspended";

export type Permission =
  | "dashboard:read"
  | "profile:read:self"
  | "profile:update:self"
  | "homework:read:self"
  | "homework:submit"
  | "homework:read:assigned"
  | "homework:create"
  | "homework:update:own"
  | "homework:delete:own"
  | "submissions:read:assigned"
  | "classes:read:assigned"
  | "classes:create:own"
  | "students:read:assigned"
  | "students:assign:assigned"
  | "announcements:read"
  | "announcements:create:assigned"
  | "children:read:linked"
  | "homework:read:linked-children"
  | "progress:read:self"
  | "progress:read:linked-children"
  | "notifications:read"
  | "messages:create:linked-parents"
  | "messages:read"
  | "ai:homework"
  | "ai:message:improve"
  | "ai:assistant"
  | "users:manage";

export interface FirebaseIdentity {
  uid: string;
  email?: string;
  emailVerified: boolean;
  authTime?: number;
}
