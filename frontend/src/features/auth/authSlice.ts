import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { syncFirebaseProfile } from "./authThunks";
import type { AuthState } from "./authTypes";
import type { Profile } from "../../types";

const initialState: AuthState = {
  firebaseUid: null,
  profile: null,
  status: "checking",
  error: null
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    clearAuth: () => ({ ...initialState, status: "unauthenticated" as const }),
    profileUpdated: (state, action: PayloadAction<Profile>) => {
      if (state.firebaseUid !== action.payload.firebaseUid) return;
      state.profile = action.payload;
      state.status = "authenticated";
      state.error = null;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(syncFirebaseProfile.pending, (state, action) => {
        state.firebaseUid = action.meta.arg.uid;
        state.status = "loading";
        state.error = null;
      })
      .addCase(syncFirebaseProfile.fulfilled, (state, action) => {
        if (state.firebaseUid !== action.meta.arg.uid) return;
        state.profile = action.payload;
        state.status = "authenticated";
        state.error = null;
      })
      .addCase(syncFirebaseProfile.rejected, (state, action) => {
        if (action.meta.condition || state.firebaseUid !== action.meta.arg.uid) return;
        state.profile = null;
        state.status = "error";
        state.error = action.payload ?? action.error.message ?? "Could not synchronize your profile.";
      });
  }
});

export const { clearAuth, profileUpdated } = authSlice.actions;
export default authSlice.reducer;
