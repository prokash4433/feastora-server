import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * AI assistant endpoint — feastora-docs/api-documentation.md §3.9.
 * Mounted at `/api/v1` (see app.ts).
 *
 * `POST /ai/chat` proxies Gemini (FR-090–FR-093): the API key stays in
 * server env (`GEMINI_API_KEY`, reserved in .env.example) and is never
 * exposed to the browser. Requests are grounded with live package data.
 * Replace the 501 stub when Stage 7 lands (auth scope per OPEN-13).
 */
export const aiRouter: Router = Router();

aiRouter.post("/ai/chat", notImplemented("POST", "/ai/chat", "planned in Stage 7"));
