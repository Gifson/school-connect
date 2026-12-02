import { createContext, PropsWithChildren, useContext, useEffect, useState } from "react";
import { onIdTokenChanged, User as FirebaseUser } from "firebase/auth";
import { useDispatch, useSelector } from "react-redux";
import { auth } from "./firebase";
import { apiRequest } from "./api";
import { clearSchool, type AppDispatch, type RootState } from "./store";
import { clearAuth } from "./features/auth/authSlice";
import { syncFirebaseProfile } from "./features/auth/authThunks";
import { clearRegistrationIntent, getRegistrationIntent } from "./features/auth/registrationIntent";

interface AuthContextValue {
  user: FirebaseUser | null;
  presenceError: string | null;
}

const AuthContext = createContext<AuthContextValue>({ user: null, presenceError: null });

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [presenceError, setPresenceError] = useState<string | null>(null);
  const dispatch = useDispatch<AppDispatch>();
  const profile = useSelector((rootState: RootState) => rootState.auth.profile);

  useEffect(() => onIdTokenChanged(auth, (firebaseUser) => {
    setUser(firebaseUser);
    if (!firebaseUser) {
      dispatch(clearAuth());
      dispatch(clearSchool());
      return;
    }
    const registrationIntent = getRegistrationIntent();
    void dispatch(syncFirebaseProfile({
      uid: firebaseUser.uid,
      fullName: registrationIntent?.fullName || firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "School user",
      requestedRole: registrationIntent?.requestedRole ?? "student",
      ...(registrationIntent?.phone ? { phone: registrationIntent.phone } : {}),
      ...(firebaseUser.photoURL ? { profileImage: firebaseUser.photoURL } : {})
    })).then((action) => {
      if (syncFirebaseProfile.fulfilled.match(action)) clearRegistrationIntent();
    });
  }), [dispatch]);

  useEffect(() => {
    if (!user || !profile || profile.firebaseUid !== user.uid || profile.role !== "student" || profile.status !== "active" ||
        !profile.isActive || !profile.emailVerified || !user.emailVerified) {
      setPresenceError(null);
      return;
    }

    let active = true;
    const heartbeat = async () => {
      try {
        await apiRequest("/auth/presence", { method: "POST" });
        if (active) setPresenceError(null);
      } catch (reason) {
        if (active) {
          setPresenceError(reason instanceof Error ? reason.message : "Student online status could not be updated.");
        }
      }
    };

    void heartbeat();
    const interval = window.setInterval(() => { void heartbeat(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user, profile?.firebaseUid, profile?.status, profile?.isActive, profile?.emailVerified]);

  return <AuthContext.Provider value={{ user, presenceError }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const { user, presenceError } = useContext(AuthContext);
  const state = useSelector((rootState: RootState) => rootState.auth);
  return {
    user,
    profile: state.profile,
    loading: state.status === "checking" || state.status === "loading",
    error: state.error,
    presenceError
  };
}
