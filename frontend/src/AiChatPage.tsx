import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert, Avatar, Box, Button, CircularProgress, Divider, IconButton, List, ListItemButton,
  ListItemText, Paper, Stack, TextField, Tooltip, Typography
} from "@mui/material";
import {
  Add, AutoAwesome, ContentCopy, DeleteOutline, MenuBook, Send, UploadFile
} from "@mui/icons-material";
import ReactMarkdown from "react-markdown";
import { apiRequest } from "./api";
import { useAuth } from "./auth";

interface AiSuggestion {
  action: string;
  label: string;
  prompt: string;
}

interface ChatMessage {
  sender: "user" | "assistant";
  content: string;
  action?: string;
  createdAt: string;
}

interface ConversationSummary {
  _id: string;
  title: string;
  updatedAt: string;
}

interface ChatResult {
  conversationId: string;
  title: string;
  messages: ChatMessage[];
  assistantMessage: ChatMessage;
}

const MAX_NOTES_LENGTH = 12_000;

export default function AiChatPage() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const firstAction = searchParams.get("action") ?? "general";
  const [action, setAction] = useState(firstAction);
  const [reference, setReference] = useState(() => ({
    ...(searchParams.get("homeworkId") ? { homeworkId: searchParams.get("homeworkId") as string } : {}),
    ...(searchParams.get("childId") ? { childId: searchParams.get("childId") as string } : {}),
    ...(searchParams.get("classId") ? { classId: searchParams.get("classId") as string } : {}),
    ...(searchParams.get("messageId") ? { messageId: searchParams.get("messageId") as string } : {})
  }));
  const [suggestions, setSuggestions] = useState<AiSuggestion[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [failedRequest, setFailedRequest] = useState<{
    message: string;
    action: string;
    reference: typeof reference;
    notes?: string;
    conversationId?: string;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const selectedSuggestion = useMemo(
    () => suggestions.find((suggestion) => suggestion.action === action),
    [action, suggestions]
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ suggestions: AiSuggestion[] }>("/ai/suggestions"),
      apiRequest<{ conversations: ConversationSummary[] }>("/ai/conversations?limit=30")
    ]).then(([suggestionResult, conversationResult]) => {
      if (!active) return;
      setSuggestions(suggestionResult.suggestions);
      setConversations(conversationResult.conversations);
      const deepLinkedSuggestion = suggestionResult.suggestions.find((item) => item.action === firstAction);
      if (deepLinkedSuggestion) setInput(deepLinkedSuggestion.prompt);
      else if (firstAction === "message-summary") setInput("Summarize this message in a few clear bullet points.");
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load the AI assistant.");
    }).finally(() => { if (active) setLoadingHistory(false); });
    return () => { active = false; };
  }, [firstAction]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  const refreshConversations = async () => {
    const result = await apiRequest<{ conversations: ConversationSummary[] }>("/ai/conversations?limit=30");
    setConversations(result.conversations);
  };

  const startNewChat = () => {
    setConversationId("");
    setMessages([]);
    setNotes("");
    setError("");
    setNotice("");
    setFailedRequest(null);
    setInput("");
  };

  const openConversation = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ conversation: { _id: string; messages: ChatMessage[] } }>(`/ai/conversations/${id}`);
      setConversationId(result.conversation._id);
      setMessages(result.conversation.messages);
      setReference({});
      const lastAction = [...result.conversation.messages].reverse().find((item) => item.action)?.action;
      if (lastAction) setAction(lastAction);
      setNotes("");
      setNotice("");
      setFailedRequest(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open this conversation.");
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (retry = false) => {
    const request = retry ? failedRequest : {
      message: input.trim(),
      action,
      reference,
      ...(action === "notes-summary" ? { notes } : {}),
      ...(conversationId ? { conversationId } : {})
    };
    if (!request) return;
    const message = request.message.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    if (!retry) {
      setMessages((current) => [...current, {
        sender: "user",
        content: message,
        action: request.action,
        createdAt: new Date().toISOString()
      }]);
      setInput("");
    }
    try {
      const result = await apiRequest<ChatResult>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          action: request.action,
          ...(request.conversationId ? { conversationId: request.conversationId } : {}),
          reference: request.reference,
          ...(request.notes ? { notes: request.notes } : {})
        })
      });
      setConversationId(result.conversationId);
      setMessages(result.messages);
      setFailedRequest(null);
      try {
        await refreshConversations();
      } catch {
        setError("Your answer was saved, but the conversation list could not be refreshed.");
      }
    } catch (reason) {
      setFailedRequest(request);
      setError(reason instanceof Error ? reason.message : "AI request failed.");
    } finally {
      setBusy(false);
    }
  };

  const deleteCurrentConversation = async () => {
    if (!conversationId) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/ai/conversations/${conversationId}`, { method: "DELETE" });
      setConversations((current) => current.filter((item) => item._id !== conversationId));
      startNewChat();
      setNotice("Conversation deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete the conversation.");
    } finally {
      setBusy(false);
    }
  };

  const attachNotes = async (file?: File) => {
    if (!file) return;
    setError("");
    if (file.type && file.type !== "text/plain" && !file.name.toLowerCase().endsWith(".txt")) {
      setError("Upload a plain text (.txt) study notes file.");
      return;
    }
    if (file.size > 48_000) {
      setError("Study notes files must be no larger than 48 KB.");
      return;
    }
    try {
      const content = await file.text();
      if (!content.trim() || content.length > MAX_NOTES_LENGTH) {
        setError("Study notes must contain 1-12,000 characters.");
        return;
      }
      setNotes(content);
      setAction("notes-summary");
      setReference({});
      setInput("Summarize these study notes and list the most important ideas.");
    } catch {
      setError("Could not read the selected notes file.");
    }
  };

  const copyMessage = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setNotice("Answer copied.");
    } catch {
      setError("Could not copy the answer to the clipboard.");
    }
  };

  const chooseSuggestion = (suggestion: AiSuggestion) => {
    setAction(suggestion.action);
    setReference({});
    setInput(suggestion.prompt);
    setFailedRequest(null);
    setError("");
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", p: { xs: 1.5, md: 3 } }}>
      <Box sx={{ maxWidth: 1440, mx: "auto" }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <Box>
            <Typography variant="overline" color="primary.main">{profile?.role} workspace</Typography>
            <Typography variant="h4" fontWeight={800}>AI school assistant</Typography>
          </Box>
          <Button component={Link} to={profile ? `/${profile.role}` : "/dashboard"} variant="outlined">
            Back to dashboard
          </Button>
        </Stack>
        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>{error}</Alert>}
        {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice("")}>{notice}</Alert>}
        <Box sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "290px minmax(0, 1fr)" },
          gap: 2,
          alignItems: "start"
        }}>
          <Paper variant="outlined" sx={{ p: 1.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}>
              <Typography fontWeight={700}>Your chats</Typography>
              <Tooltip title="Start a new chat">
                <IconButton aria-label="Start a new chat" onClick={startNewChat}><Add /></IconButton>
              </Tooltip>
            </Stack>
            <Divider />
            {loadingHistory
              ? <Box sx={{ display: "grid", placeItems: "center", p: 3 }}><CircularProgress size={24} /></Box>
              : conversations.length
                ? <List dense sx={{ maxHeight: { md: "65vh" }, overflow: "auto" }}>
                  {conversations.map((conversation) => (
                    <ListItemButton
                      key={conversation._id}
                      selected={conversation._id === conversationId}
                      onClick={() => void openConversation(conversation._id)}
                      disabled={busy}
                    >
                      <ListItemText
                        primary={conversation.title}
                        secondary={new Date(conversation.updatedAt).toLocaleString()}
                        primaryTypographyProps={{ noWrap: true }}
                      />
                    </ListItemButton>
                  ))}
                </List>
                : <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Saved conversations will appear here.</Typography>}
          </Paper>

          <Paper variant="outlined" sx={{ minHeight: { xs: "75vh", md: "78vh" }, display: "flex", flexDirection: "column" }}>
            <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center" sx={{ p: 2 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Avatar sx={{ bgcolor: "primary.main" }}><AutoAwesome /></Avatar>
                <Box>
                  <Typography fontWeight={700}>{selectedSuggestion?.label ?? "School and learning help"}</Typography>
                  <Typography variant="caption" color="text.secondary">School records are checked against your account permissions.</Typography>
                </Box>
              </Stack>
              {conversationId && (
                <Tooltip title="Delete this conversation">
                  <IconButton aria-label="Delete this conversation" onClick={() => void deleteCurrentConversation()} disabled={busy}>
                    <DeleteOutline />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
            <Divider />
            {!!suggestions.length && (
              <Stack direction="row" gap={1} flexWrap="wrap" sx={{ p: 2, pb: 1 }}>
                {suggestions.map((suggestion) => (
                  <Button
                    key={suggestion.action}
                    size="small"
                    variant={action === suggestion.action ? "contained" : "outlined"}
                    onClick={() => chooseSuggestion(suggestion)}
                    disabled={busy}
                  >
                    {suggestion.label}
                  </Button>
                ))}
              </Stack>
            )}
            <Box sx={{ flex: 1, p: { xs: 1.5, sm: 2.5 }, overflowY: "auto", maxHeight: "60vh" }}>
              {messages.length === 0 && (
                <Box sx={{ textAlign: "center", maxWidth: 560, mx: "auto", py: { xs: 4, md: 8 } }}>
                  <AutoAwesome color="primary" sx={{ fontSize: 40 }} />
                  <Typography variant="h6" sx={{ mt: 1 }}>How can I help?</Typography>
                  <Typography color="text.secondary">
                    Ask for learning help, a school-data summary, or a draft. AI suggestions are not sent or applied automatically.
                  </Typography>
                </Box>
              )}
              <Stack spacing={2}>
                {messages.map((message, index) => (
                  <Box key={`${message.createdAt}-${index}`} sx={{
                    alignSelf: message.sender === "user" ? "flex-end" : "stretch",
                    maxWidth: message.sender === "user" ? "90%" : "100%"
                  }}>
                    <Paper
                      variant={message.sender === "user" ? "elevation" : "outlined"}
                      elevation={message.sender === "user" ? 0 : 0}
                      sx={{
                        p: 1.75,
                        bgcolor: message.sender === "user" ? "primary.main" : "background.paper",
                        color: message.sender === "user" ? "primary.contrastText" : "text.primary",
                        borderRadius: 2
                      }}
                    >
                      {message.sender === "user"
                        ? <Typography sx={{ whiteSpace: "pre-wrap" }}>{message.content}</Typography>
                        : <Box sx={{
                          "& p:first-of-type": { mt: 0 },
                          "& p:last-child": { mb: 0 },
                          "& pre": { overflowX: "auto", p: 1.5, bgcolor: "action.hover", borderRadius: 1 },
                          "& table": { display: "block", overflowX: "auto" }
                        }}><ReactMarkdown>{message.content}</ReactMarkdown></Box>}
                    </Paper>
                    {message.sender === "assistant" && (
                      <Tooltip title="Copy answer">
                        <IconButton size="small" aria-label="Copy answer" onClick={() => void copyMessage(message.content)}>
                          <ContentCopy fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                ))}
                {busy && <Stack direction="row" spacing={1} alignItems="center" color="text.secondary"><CircularProgress size={18} /><Typography variant="body2">Thinking...</Typography></Stack>}
                <div ref={bottomRef} />
              </Stack>
            </Box>
            <Divider />
            <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
              {profile?.role === "student" && action === "notes-summary" && (
                <Alert severity="info" icon={<MenuBook />} sx={{ mb: 1 }}>
                  {notes ? `Study notes attached (${notes.length.toLocaleString()} characters). They are sent for this request only.` : "Attach a plain text study-notes file to summarize."}
                </Alert>
              )}
              <TextField
                fullWidth
                multiline
                minRows={2}
                maxRows={7}
                label="Ask the assistant"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
                inputProps={{ maxLength: 4000 }}
                helperText={`${input.length}/4000 characters`}
                disabled={busy}
              />
              <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} gap={1} sx={{ mt: 1 }}>
                <Stack direction="row" spacing={1}>
                  {profile?.role === "student" && (
                    <Button component="label" startIcon={<UploadFile />} size="small" disabled={busy}>
                      Attach notes
                      <input
                        hidden
                        type="file"
                        accept=".txt,text/plain"
                        onChange={(event) => {
                          void attachNotes(event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </Button>
                  )}
                  {failedRequest && (
                    <Button size="small" onClick={() => void sendMessage(true)} disabled={busy}>
                      Retry last request
                    </Button>
                  )}
                </Stack>
                <Button
                  variant="contained"
                  endIcon={<Send />}
                  onClick={() => void sendMessage()}
                  disabled={busy || !input.trim() || (action === "notes-summary" && !notes)}
                >
                  Send
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                AI can make mistakes. Verify important information with your teacher or school.
              </Typography>
            </Box>
          </Paper>
        </Box>
      </Box>
    </Box>
  );
}
