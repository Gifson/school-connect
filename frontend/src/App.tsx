import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { Alert, Box, CircularProgress } from "@mui/material";
import { useAuth } from "./auth";
import AuthPage from "./AuthPage";
import Dashboard from "./Dashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import RoleGuard from "./components/RoleGuard";
import UnauthorizedPage from "./components/UnauthorizedPage";
import AuthLoadingScreen from "./components/AuthLoadingScreen";
import PendingApprovalPage from "./components/PendingApprovalPage";
import AccountStatusPage from "./components/AccountStatusPage";
import EmailVerificationPage from "./components/EmailVerificationPage";
import AdminUserManagement from "./admin/AdminUserManagement";
import { getAccountPath } from "./accountRouting";
import type { Role } from "./types";

const AiChatPage = lazy(() => import("./AiChatPage"));

export default function App() {
  return <Routes>
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage />} />
    <Route path="/forgot-password" element={<AuthPage />} />
    <Route path="/pending-approval" element={<PendingApprovalPage />} />
    <Route path="/account-status" element={<AccountStatusPage />} />
    <Route path="/verify-email" element={<EmailVerificationPage />} />
    <Route path="/" element={<EntryRedirect />} />
    <Route path="/dashboard" element={<EntryRedirect />} />
    <Route path="/unauthorized" element={<UnauthorizedPage />} />
    <Route element={<ProtectedRoute />}>
      <Route path="/assistant" element={<Suspense fallback={<Box sx={{ display: "grid", placeItems: "center", minHeight: "50vh" }}><CircularProgress /></Box>}><AiChatPage /></Suspense>} />
      <Route element={<RoleGuard roles={["student"]} />}>
        <Route path="/student" element={<Dashboard section="" />} />
        <Route path="/student/:section" element={<DashboardSection role="student" />} />
      </Route>
      <Route element={<RoleGuard roles={["teacher"]} />}>
        <Route path="/teacher" element={<Dashboard section="" />} />
        <Route path="/teacher/:section" element={<DashboardSection role="teacher" />} />
      </Route>
      <Route element={<RoleGuard roles={["parent"]} />}>
        <Route path="/parent" element={<Dashboard section="" />} />
        <Route path="/parent/:section" element={<DashboardSection role="parent" />} />
      </Route>
      <Route element={<RoleGuard roles={["admin"]} />}>
        <Route path="/admin" element={<AdminUserManagement />} />
      </Route>
    </Route>
    <Route path="*" element={<EntryRedirect />} />
  </Routes>;
}

function DashboardSection({ role }: { role: Role }) {
  const { section } = useParams();
  const sections = role === "teacher"
    ? ["assignments", "announcements", "messages", "classes", "students"]
    : ["assignments", "announcements", "messages"];
  if (!section || !sections.includes(section)) {
    return <Navigate to={`/${role}`} replace />;
  }
  return <Dashboard section={section} />;
}

function EntryRedirect() {
  const { user, profile, loading } = useAuth();
  if (loading) return <AuthLoadingScreen />;
  if (user && profile) {
    return <Navigate to={getAccountPath(profile, user.emailVerified)} replace />;
  }
  if (user) return <Box sx={{ maxWidth: 620, mx: "auto", mt: "12vh", p: 3 }}><Alert severity="error">Your school profile could not be loaded.</Alert></Box>;
  return <Navigate to="/login" replace />;
}
