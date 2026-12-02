import { useState } from "react";
import { Alert, Button, Paper, Stack, Typography } from "@mui/material";
import { sendEmailVerification } from "firebase/auth";
import { Navigate } from "react-router-dom";
import { getAccountPath } from "../accountRouting";
import { useAuth } from "../auth";
import AuthLoadingScreen from "./AuthLoadingScreen";

export default function EmailVerificationPage() {
  const { user, profile, loading, error } = useAuth();
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  if (loading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile) return <Alert severity="error">{error ?? "Your school profile could not be loaded."}</Alert>;
  if (profile.status === "pending") return <Navigate to="/pending-approval" replace />;
  if (profile.status !== "active" || !profile.isActive) return <Navigate to="/account-status" replace />;
  if (profile.emailVerified && user.emailVerified) {
    return <Navigate to={getAccountPath(profile, user.emailVerified)} replace />;
  }

  return (
    <Stack alignItems="center" justifyContent="center" sx={{ minHeight: "100vh", p: 2 }}>
      <Paper sx={{ width: "min(100%, 520px)", p: { xs: 3, sm: 5 } }} elevation={3}>
        <Stack spacing={2}>
          <Typography variant="h4" fontWeight={800}>Verify your email</Typography>
          <Typography color="text.secondary">Verify your email address before accessing school services.</Typography>
          {message && <Alert severity="success">{message}</Alert>}
          {actionError && <Alert severity="error">{actionError}</Alert>}
          <Button variant="outlined" onClick={async () => {
            try {
              await sendEmailVerification(user);
              setActionError("");
              setMessage("Verification email sent.");
            } catch (reason) {
              setActionError(reason instanceof Error ? reason.message : "Could not resend verification email.");
            }
          }}>Resend verification email</Button>
          <Button variant="contained" onClick={async () => {
            try {
              await user.reload();
              await user.getIdToken(true);
              setActionError("");
            } catch (reason) {
              setActionError(reason instanceof Error ? reason.message : "Could not refresh verification status.");
            }
          }}>I’ve verified my email</Button>
        </Stack>
      </Paper>
    </Stack>
  );
}
