import { useState } from "react";
import { Alert, Button, Paper, Stack, Typography } from "@mui/material";
import { sendEmailVerification, signOut } from "firebase/auth";
import { Navigate } from "react-router-dom";
import { getAccountPath } from "../accountRouting";
import { useAuth } from "../auth";
import { auth } from "../firebase";
import AuthLoadingScreen from "./AuthLoadingScreen";

export default function PendingApprovalPage() {
  const { user, profile, loading, error } = useAuth();
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  if (loading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile) return <Alert severity="error">{error ?? "Your school profile could not be loaded."}</Alert>;
  if (profile.status !== "pending") return <Navigate to={getAccountPath(profile, user.emailVerified)} replace />;

  const refresh = async () => {
    try {
      await user.reload();
      await user.getIdToken(true);
      setActionError("");
      setNotice("Account status refreshed.");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not refresh account status.");
    }
  };

  return (
    <Stack alignItems="center" justifyContent="center" sx={{ minHeight: "100vh", p: 2 }}>
      <Paper sx={{ width: "min(100%, 520px)", p: { xs: 3, sm: 5 } }} elevation={3}>
        <Stack spacing={2}>
          <Typography variant="h4" fontWeight={800}>Awaiting school approval</Typography>
          <Typography color="text.secondary">
            Your request to join as a {profile.requestedRole ?? profile.role} is pending review. You’ll have access when the school administrator approves it.
          </Typography>
          {!user.emailVerified && (
            <Alert severity="warning">Verify your email address so the school can approve your request.</Alert>
          )}
          {notice && <Alert severity="success">{notice}</Alert>}
          {actionError && <Alert severity="error">{actionError}</Alert>}
          {!user.emailVerified && (
            <Button variant="outlined" onClick={async () => {
              try {
                await sendEmailVerification(user);
                setActionError("");
                setNotice("Verification email sent.");
              } catch (reason) {
                setActionError(reason instanceof Error ? reason.message : "Could not resend verification email.");
              }
            }}>Resend verification email</Button>
          )}
          <Button variant="contained" onClick={() => void refresh()}>Refresh status</Button>
          <Button onClick={() => void signOut(auth)}>Sign out</Button>
        </Stack>
      </Paper>
    </Stack>
  );
}
