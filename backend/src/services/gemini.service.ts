
import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { ApiError } from "../utils/ApiError.js";

export interface GeminiTurn {
  role: "user" | "model";
  text: string;
}

let client: GoogleGenAI | undefined;
let configuredApiKey: string | undefined;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new ApiError(
      503,
      "Gemini is not configured. Set GEMINI_API_KEY in the backend environment."
    );
  }

  if (!client || configuredApiKey !== apiKey) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 30_000,
        retryOptions: {
          attempts: 2,
          initialDelay: 0.5,
          maxDelay: 2
        }
      }
    });

    configuredApiKey = apiKey;
  }

  return client;
}

function providerStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  if ("status" in error && typeof error.status === "number") {
    return error.status;
  }

  if ("statusCode" in error && typeof error.statusCode === "number") {
    return error.statusCode;
  }

  if ("code" in error && typeof error.code === "number") {
    return error.code;
  }

  if (
    "response" in error &&
    error.response &&
    typeof error.response === "object" &&
    "status" in error.response &&
    typeof error.response.status === "number"
  ) {
    return error.response.status;
  }

  return undefined;
}

function logProviderError(error: unknown): void {
  const apiKey = process.env.GEMINI_API_KEY ?? "";

  const redact = (value: string): string => {
    if (!apiKey) return value;
    return value.split(apiKey).join("[REDACTED]");
  };

  if (error instanceof Error) {
    const providerError = error as Error & {
      status?: number;
      statusCode?: number;
      code?: number | string;
    };

    console.error("[GEMINI ORIGINAL ERROR]", {
      name: providerError.name,
      message: redact(providerError.message),
      status: providerError.status,
      statusCode: providerError.statusCode,
      code: providerError.code
    });

    return;
  }

  console.error("[GEMINI ORIGINAL ERROR]", redact(String(error)));
}

function mapProviderError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  const status = providerStatus(error);
  const name = error instanceof Error ? error.name : "";

  if (status === 400) {
    return new ApiError(
      502,
      "Gemini rejected the request. Check the model and request configuration."
    );
  }

  if (status === 401 || status === 403) {
    return new ApiError(
      503,
      "Gemini is not authorized. Check the backend API key and project permissions."
    );
  }

  if (status === 404) {
    return new ApiError(
      502,
      "The configured Gemini model was not found. Check GEMINI_MODEL."
    );
  }

  if (status === 429) {
    return new ApiError(
      429,
      "Gemini quota is temporarily exceeded. Please try again later."
    );
  }

  if (
    status === 408 ||
    name.toLowerCase().includes("timeout")
  ) {
    return new ApiError(
      504,
      "Gemini took too long to respond. Please retry."
    );
  }

  if (status && status >= 500) {
    return new ApiError(
      502,
      "Gemini is temporarily unavailable. Please retry."
    );
  }

  return new ApiError(
    502,
    "Gemini could not complete the request. Please check the backend logs."
  );
}

export async function generateGeminiText(input: {
  systemInstruction: string;
  turns: GeminiTurn[];
  maxOutputTokens: number;
}): Promise<string> {
  let response: GenerateContentResponse;

  try {
    const model =
      process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";

    response = await getClient().models.generateContent({
      model,

      contents: input.turns.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }]
      })),

      config: {
        systemInstruction: input.systemInstruction,
        temperature: 0.35,
        maxOutputTokens: input.maxOutputTokens
      }
    });
  } catch (error) {
    // Log the original Gemini error before mapping it.
    logProviderError(error);

    throw mapProviderError(error);
  }

  const generatedText = response.text?.trim();

  if (!generatedText) {
    throw new ApiError(
      502,
      "Gemini returned no text. Please rephrase your request and try again."
    );
  }

  if (generatedText.length > 16_000) {
    throw new ApiError(
      502,
      "Gemini's response exceeded the allowed length. Please request a shorter answer."
    );
  }

  return generatedText;
}
