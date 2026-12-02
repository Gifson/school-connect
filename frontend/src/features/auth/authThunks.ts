import { createAsyncThunk } from "@reduxjs/toolkit";
import { apiRequest } from "../../api";
import type { Profile } from "../../types";
import type { RootState } from "../../store";
import type { SyncProfileArgs } from "./authTypes";

export const syncFirebaseProfile = createAsyncThunk<
  Profile,
  SyncProfileArgs,
  { rejectValue: string; state: RootState }
>(
  "auth/syncFirebaseProfile",
  async ({ uid, fullName, profileImage, requestedRole, phone }, { rejectWithValue }) => {
    try {
      const { user } = await apiRequest<{ user: Profile }>("/auth/sync", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          requestedRole: requestedRole ?? "student",
          ...(phone ? { phone } : {}),
          ...(profileImage ? { profileImage } : {})
        })
      });
      if (user.firebaseUid !== uid) return rejectWithValue("The API returned a different Firebase profile.");
      return user;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Could not synchronize your profile.");
    }
  },
  {
    condition: ({ uid }, { getState }) => {
      const auth = getState().auth;
      return auth.firebaseUid !== uid || auth.status !== "loading";
    }
  }
);
