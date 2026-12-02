import { Box, CircularProgress, Typography } from "@mui/material";

export default function AuthLoadingScreen() {
  return (
    <Box role="status" aria-live="polite" sx={{ minHeight: "100vh", display: "grid", placeContent: "center", justifyItems: "center", gap: 2 }}>
      <CircularProgress />
      <Typography color="text.secondary">Checking your account…</Typography>
    </Box>
  );
}
