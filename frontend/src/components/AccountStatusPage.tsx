import { Alert, Button, Paper, Stack, Typography } from "@mui/material";
import { signOut } from "firebase/auth";
import { Navigate } from "react-router-dom";
import { getAccountPath } from "../accountRouting";
import { useAuth } from "../auth";
import { auth } from "../firebase";
import AuthLoadingScreen from "./AuthLoadingScreen";

export default function AccountStatusPage() {
  const { user, profile, loading, error } = useAuth();
  if (loading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile) return <Alert severity="error">{error ?? "Your school profile could not be loaded."}</Alert>;
  if (profile.status === "pending") return <Navigate to="/pending-approval" replace />;
  if (profile.status === "active" && profile.isActive) {
    return <Navigate to={getAccountPath(profile, user.emailVerified)} replace />;
  }

  const rejected = profile.status === "rejected";
  return (
    <Stack alignItems="center" justifyContent="center" sx={{ minHeight: "100vh", p: 2 }}>
      <Paper sx={{ width: "min(100%, 520px)", p: { xs: 3, sm: 5 } }} elevation={3}>
        <Stack spacing={2}>
          <Typography variant="h4" fontWeight={800}>{rejected ? "Registration not approved" : "Account suspended"}</Typography>
          <Typography color="text.secondary">
            {rejected
              ? profile.rejectionReason || "Contact your school administrator for more information."
              : "Contact your school administrator if you believe this account status is incorrect."}
          </Typography>
          <Button variant="contained" onClick={() => void signOut(auth)}>Sign out</Button>
        </Stack>
      </Paper>
    </Stack>
  );
}
