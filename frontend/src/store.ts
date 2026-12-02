import { configureStore, createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { AnnouncementItem, HomeworkItem, Submission } from "./types";
import authReducer from "./features/auth/authSlice";

interface SchoolState {
  homework: HomeworkItem[];
  submissions: Submission[];
  announcements: AnnouncementItem[];
}

const initialState: SchoolState = { homework: [], submissions: [], announcements: [] };
const schoolSlice = createSlice({
  name: "school",
  initialState,
  reducers: {
    setHomework: (state, action: PayloadAction<{ homework: HomeworkItem[]; submissions: Submission[] }>) => {
      state.homework = action.payload.homework;
      state.submissions = action.payload.submissions;
    },
    setAnnouncements: (state, action: PayloadAction<AnnouncementItem[]>) => { state.announcements = action.payload; },
    clearSchool: () => initialState
  }
});

export const { setHomework, setAnnouncements, clearSchool } = schoolSlice.actions;
export const store = configureStore({ reducer: { auth: authReducer, school: schoolSlice.reducer } });
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
