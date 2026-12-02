import { Button, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";

export default function UnauthorizedPage({ message = "You do not have permission to access this page." }: { message?: string }) {
  const { profile } = useAuth();
  return (
    <Stack alignItems="center" justifyContent="center" spacing={2} sx={{ minHeight: "100vh", px: 3, textAlign: "center" }}>
      <Typography variant="h4" fontWeight={800}>Access denied</Typography>
      <Typography color="text.secondary">{message}</Typography>
      <Button component={Link} to={profile ? `/${profile.role}` : "/login"} variant="contained">Continue</Button>
    </Stack>
  );
}
