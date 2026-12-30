/**
 * HTTP translation for the AI endpoints (FR-090–FR-093).
 *
 * Thin by design: parse → service → uniform envelope. Everything that can
 * fail does so as an `AppError` (validation, AI_* provider failures) and is
 * rendered by the global error handler, so the client always receives the
 * standard `{ success, message, error: { code } }` shape and can map the
 * `AI_*` code to a friendly message.
 */
import type { RequestHandler } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { chat } from "./ai.service.js";
import { chatRequestSchema } from "./ai.validation.js";

/**
 * `POST /ai/chat` — public/customer (OPEN-13). Guests may chat without an
 * account; a signed-in customer's token (when present) only keys the rate
 * limiter. The body is validated before a single MongoDB or Gemini call is
 * made, so malformed or oversized payloads cost nothing downstream.
 */
export const chatHandler: RequestHandler = asyncHandler(async (req, res) => {
  const input = chatRequestSchema.parse(req.body);
  const result = await chat(input);
  sendSuccess(res, result, "OK");
});
