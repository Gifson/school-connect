export type Role = "student" | "teacher" | "parent" | "admin";
export type RegistrationRole = Exclude<Role, "admin">;

export interface Profile {
  _id: string;
  firebaseUid: string;
  fullName: string;
  email: string;
  role: Role;
  requestedRole?: RegistrationRole;
  status: "active" | "pending" | "rejected" | "suspended";
  emailVerified: boolean;
  isActive: boolean;
  phone?: string;
  profileImage?: string | null;
  rejectionReason?: string;
  createdAt?: string;
  approvedAt?: string;
  classId?: string;
  linkedChildren: string[];
}

export interface HomeworkItem {
  _id: string;
  title: string;
  description: string;
  subject: string;
  dueDate: string;
  classId: string;
  assignedStudentIds: string[];
}

export interface Submission {
  homeworkId: string;
  submissionStatus: string;
}

export interface AnnouncementItem {
  _id: string;
  title: string;
  description: string;
  createdAt: string;
}
