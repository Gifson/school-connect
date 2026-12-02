import { useEffect, useState } from "react";
import { AutoAwesome } from "@mui/icons-material";
import { Alert, Button, Paper, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { apiRequest } from "../api";

interface Suggestion {
  action: string;
  label: string;
  prompt: string;
}

export default function AiAssistantWidget() {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest<{ suggestions: Suggestion[] }>("/ai/suggestions")
      .then((result) => { if (active) setSuggestions(result.suggestions.slice(0, 3)); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load AI suggestions.");
      });
    return () => { active = false; };
  }, []);

  return (
    <Paper variant="outlined" sx={{ p: 2.5, mb: 2.5 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }} justifyContent="space-between">
        <div>
          <Typography variant="h6" fontWeight={700}>AI school assistant</Typography>
          <Typography variant="body2" color="text.secondary">
            Get role-specific help using only school information you are authorized to see.
          </Typography>
        </div>
        <Button component={Link} to="/assistant" variant="contained" startIcon={<AutoAwesome />}>
          Open assistant
        </Button>
      </Stack>
      {error && <Alert severity="warning" sx={{ mt: 2 }}>{error}</Alert>}
      {!!suggestions.length && (
        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
          {suggestions.map((suggestion) => (
            <Button
              key={suggestion.action}
              component={Link}
              to={`/assistant?action=${encodeURIComponent(suggestion.action)}`}
              size="small"
              variant="outlined"
            >
              {suggestion.label}
            </Button>
          ))}
        </Stack>
      )}
    </Paper>
  );
}
