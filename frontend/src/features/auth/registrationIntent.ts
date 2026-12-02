import type { RegistrationRole } from "../../types";

export interface RegistrationIntent {
  fullName?: string;
  requestedRole: RegistrationRole;
  phone?: string;
}

let pendingRegistrationIntent: RegistrationIntent | null = null;

export function setRegistrationIntent(intent: RegistrationIntent): void {
  pendingRegistrationIntent = intent;
}

export function getRegistrationIntent(): RegistrationIntent | null {
  return pendingRegistrationIntent;
}

export function clearRegistrationIntent(): void {
  pendingRegistrationIntent = null;
}
