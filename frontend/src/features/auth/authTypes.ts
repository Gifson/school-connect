import type { Profile } from "../../types";
import type { RegistrationRole } from "../../types";

export type AuthStatus = "checking" | "loading" | "authenticated" | "unauthenticated" | "error";

export interface AuthState {
  firebaseUid: string | null;
  profile: Profile | null;
  status: AuthStatus;
  error: string | null;
}

export interface SyncProfileArgs {
  uid: string;
  fullName: string;
  profileImage?: string;
  requestedRole?: RegistrationRole;
  phone?: string;
}
