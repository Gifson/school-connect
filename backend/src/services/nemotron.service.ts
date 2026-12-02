import type { GeminiTurn } from "./gemini.service.js";
import { ApiError } from "../utils/ApiError.js";

export async function generateNemotronText(input: {
  systemInstruction: string;
  turns: GeminiTurn[];
  maxOutputTokens: number;
}): Promise<string> {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  if (!apiKey) throw new ApiError(503, "Nemotron is not configured. Set NVIDIA_API_KEY in the backend environment.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL?.trim() || "nvidia/llama-3.1-nemotron-70b-instruct",
        messages: [
          { role: "system", content: input.systemInstruction },
          ...input.turns.map((turn) => ({
            role: turn.role === "model" ? "assistant" : "user",
            content: turn.text
          }))
        ],
        temperature: 0.35,
        max_tokens: input.maxOutputTokens
      })
    });
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(503, "Nemotron is not authorized. Check the backend NVIDIA configuration.");
    }
    if (response.status === 429) throw new ApiError(429, "Nemotron quota is temporarily exceeded. Please try again later.");
    if (response.status === 408) throw new ApiError(504, "Nemotron took too long to respond. Please retry.");
    if (!response.ok) throw new ApiError(502, "Nemotron is temporarily unavailable. Please retry.");
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text) throw new ApiError(502, "Nemotron returned no text. Please retry.");
    if (text.length > 16_000) throw new ApiError(502, "Nemotron's response exceeded the allowed length.");
    return text;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) throw new ApiError(504, "Nemotron took too long to respond. Please retry.");
    throw new ApiError(502, "Nemotron could not complete the request. Please retry.");
  } finally {
    clearTimeout(timeout);
  }
}
