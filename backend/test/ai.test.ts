import assert from "node:assert/strict";
import test from "node:test";
import { legacyAiInput, validateAiChatInput } from "../src/services/ai.service.js";
import { ApiError } from "../src/utils/ApiError.js";

function assertApiError(action: () => unknown, status: number) {
  assert.throws(action, (error: unknown) =>
    error instanceof ApiError && error.status === status
  );
}

test("AI chat validates role-specific actions and references", () => {
  const homeworkId = "65f0c2e07d9b6b4c23a11401";
  const input = validateAiChatInput("student", {
    message: "Explain this assignment",
    action: "homework-explanation",
    reference: { homeworkId }
  });
  assert.equal(input.action, "homework-explanation");
  assert.equal(input.reference.homeworkId, homeworkId);

  assertApiError(() => validateAiChatInput("student", {
    message: "List students",
    action: "class-performance"
  }), 403);
  assertApiError(() => validateAiChatInput("student", {
    message: "Explain this assignment",
    action: "general",
    reference: { homeworkId }
  }), 400);
});

test("AI notes are limited to student notes summaries and require note text", () => {
  assert.equal(validateAiChatInput("student", {
    message: "Summarize these notes",
    action: "notes-summary",
    notes: "Cell structure"
  }).notes, "Cell structure");

  assertApiError(() => validateAiChatInput("student", {
    message: "Summarize these notes",
    action: "notes-summary"
  }), 400);
  assertApiError(() => validateAiChatInput("teacher", {
    message: "Summarize these notes",
    action: "notes-summary",
    notes: "Private notes"
  }), 403);
});

test("AI chat rejects malformed, oversized, and unknown input", () => {
  assertApiError(() => validateAiChatInput("student", null), 400);
  assertApiError(() => validateAiChatInput("student", {
    message: " ",
    action: "general"
  }), 400);
  assertApiError(() => validateAiChatInput("student", {
    message: "x".repeat(4001),
    action: "general"
  }), 400);
  assertApiError(() => validateAiChatInput("student", {
    message: "Hello",
    action: "general",
    role: "admin"
  }), 400);
});

test("legacy AI requests preserve teacher rewrite and provider validation", () => {
  const request = legacyAiInput({
    role: "teacher"
  } as Parameters<typeof legacyAiInput>[0], {
    provider: "nemotron",
    task: "message-rewrite",
    prompt: "Improve this message",
    context: "Please remember the field trip form."
  });
  assert.equal(request.action, "writing-improvement");
  assert.match(request.message, /field trip form/);

  assertApiError(() => legacyAiInput({
    role: "student"
  } as Parameters<typeof legacyAiInput>[0], {
    provider: "gemini",
    task: "message-rewrite",
    prompt: "Rewrite",
    context: "text"
  }), 403);
});
