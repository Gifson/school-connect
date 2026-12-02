import type { UserProfile } from "../models.js";
import type { FirebaseIdentity } from "./rbac.js";

declare global {
  namespace Express {
    interface Request {
      firebaseIdentity?: FirebaseIdentity;
      user?: UserProfile;
    }
  }
}

export {};
