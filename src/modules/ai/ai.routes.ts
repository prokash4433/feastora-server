import { Router } from "express";
import { optionalAuth } from "../../middlewares/authenticate.js";
import { rateLimit } from "../../middlewares/rate-limit.js";
import { chatHandler } from "./ai.controller.js";

/**
 * AI assistant endpoints — feastora-docs/api-documentation.md §3.9.
 * Mounted at `/api/v1` (see app.ts) with an `/api` alias for clients that
 * call the short form `POST /api/ai/chat`.
 *
 * `POST /ai/chat` proxies Gemini (FR-090–FR-093): the API key stays in
 * server env (`GEMINI_API_KEY`) and is never exposed to the browser.
 * Requests are grounded with live package data (see `ai.service.ts`).
 *
 * Auth scope: public/customer (OPEN-13) — a guest may chat; `optionalAuth`
 * attaches an identity when a valid JWT is present purely so the rate
 * limiter can count per account instead of per IP alone. No authorization
 * decision is made from it, and no conversation is ever stored server-side,
 * so one customer's chat can never leak to another.
 */
export const aiRouter: Router = Router();

/**
 * Stricter-than-global limiter (security-plan §7.5): every request costs a
 * real Gemini round-trip, so an abusive client is capped quickly while a
 * normal conversation (typing speed) never notices.
 */
const chatLimiter = rateLimit({
  windowMs: 5 * 60_000,
  max: 30,
  keyPrefix: "ai:chat",
});

aiRouter.post("/ai/chat", optionalAuth, chatLimiter, chatHandler);
