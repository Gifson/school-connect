import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate } from "../middleware/authenticate.js";
import { requireActiveUser, requirePermission, requireVerifiedEmail } from "../middleware/authorize.js";
import { AiConversation } from "../models.js";
import { aiSuggestions } from "../types/ai.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  buildAiUserTurn,
  chatWithAi,
  createAiSystemInstruction,
  deleteOwnedConversation,
  getOwnedConversation,
  getOwnedConversations,
  legacyAiInput,
  validateAiChatInput
} from "../services/ai.service.js";
import { buildAiContext } from "../services/aiContext.service.js";
import { generateNemotronText } from "../services/nemotron.service.js";

const router = Router();
const protect = [authenticate, requireActiveUser, requireVerifiedEmail, requirePermission("ai:assistant")] as const;
const chatLimiter = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "AI request limit reached. Please wait a minute and try again." }
});

function getProfile(request: Request) {
  if (!request.user) throw new ApiError(401, "Authenticated profile is required.");
  return request.user;
}

function getRouteId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] ?? "" : value;
}

router.get("/ai/suggestions", ...protect, asyncHandler(async (request, response) => {
  response.json({ suggestions: aiSuggestions[getProfile(request).role] });
}));

router.get("/ai/conversations", ...protect, asyncHandler(async (request, response) => {
  const rawLimit = request.query.limit;
  const limit = rawLimit === undefined ? 20 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ApiError(400, "Conversation limit must be an integer between 1 and 50.");
  }
  const rawCursor = request.query.cursor;
  if (rawCursor !== undefined && typeof rawCursor !== "string") {
    throw new ApiError(400, "Invalid conversation cursor.");
  }
  response.json(await getOwnedConversations(getProfile(request), limit, rawCursor));
}));

router.get("/ai/conversations/:id", ...protect, asyncHandler(async (request, response) => {
  response.json(await getOwnedConversation(getProfile(request), getRouteId(request.params.id)));
}));

router.delete("/ai/conversations/:id", ...protect, asyncHandler(async (request, response) => {
  await deleteOwnedConversation(getProfile(request), getRouteId(request.params.id));
  response.status(204).end();
}));

router.post("/ai/chat", ...protect, chatLimiter, asyncHandler(async (request, response) => {
  const profile = getProfile(request);
  const input = validateAiChatInput(profile.role, request.body);
  response.json(await chatWithAi(profile, input));
}));

router.post("/ai", ...protect, chatLimiter, asyncHandler(async (request, response) => {
  const profile = getProfile(request);
  const input = legacyAiInput(profile, request.body);
  const provider = (request.body as Record<string, unknown>).provider;
  if (provider === "gemini") {
    const result = await chatWithAi(profile, input);
    response.json({ response: result.assistantMessage.content, conversationId: result.conversationId });
    return;
  }

  const context = await buildAiContext(profile, input.action, input.reference);
  const result = context.directResponse ?? await generateNemotronText({
    systemInstruction: createAiSystemInstruction(profile.role, input.action),
    turns: [{
      role: "user",
      text: buildAiUserTurn(input.message, context.text)
    }],
    maxOutputTokens: 1200
  });
  const saved = await AiConversation.create({
    userId: profile._id,
    userRole: profile.role,
    provider: "nemotron",
    title: input.message.replace(/\s+/g, " ").slice(0, 80),
    question: input.message,
    response: result,
    messages: [
      { sender: "user", content: input.message, action: input.action },
      { sender: "assistant", content: result, action: input.action }
    ],
    contextRefs: context.references
  });
  response.json({ response: result, conversationId: saved._id.toString() });
}));

export { router as aiRouter };
