import { Alert, Box } from "@mui/material";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../auth";
import AuthLoadingScreen from "./AuthLoadingScreen";
import { getAccountPath } from "../accountRouting";

export default function ProtectedRoute() {
  const { user, profile, loading, error } = useAuth();
  if (loading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile) return <Box sx={{ maxWidth: 620, mx: "auto", mt: "12vh", p: 3 }}>
    <Alert severity="error">{error ?? "Your school profile could not be loaded."}</Alert>
  </Box>;
  const target = getAccountPath(profile, user.emailVerified);
  if (target !== (profile.role === "admin" ? "/admin" : `/${profile.role}`)) {
    return <Navigate to={target} replace />;
  }
  if (!profile.emailVerified || !user.emailVerified) return <Navigate to="/verify-email" replace />;
  return <Outlet />;
}
