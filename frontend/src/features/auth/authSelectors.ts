import type { RootState } from "../../store";

export const selectAuth = (state: RootState) => state.auth;
export const selectProfile = (state: RootState) => state.auth.profile;
export const selectRole = (state: RootState) => state.auth.profile?.role ?? null;
export const selectAuthLoading = (state: RootState) =>
  state.auth.status === "checking" || state.auth.status === "loading";
