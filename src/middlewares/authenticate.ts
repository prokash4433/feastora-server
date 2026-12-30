import type { RequestHandler } from "express";
import { extractBearerToken, verifyToken } from "../auth/session.js";
import { AppError } from "../utils/app-error.js";

/**
 * Authentication middleware (CH-2) — `requireAuth`, the first gate of every
 * protected API route (feastora-docs/user-roles-and-permissions.md §4):
 *
 *   Authorization: Bearer <Better Auth JWT>  →  verifyToken  →  req.user
 *   missing / invalid / expired token        →  401 UNAUTHORIZED
 *
 * The token is verified against the Next.js app's JWKS endpoint, so this
 * middleware never stores secrets and never touches the database. Route
 * modules mount it per route in their `*.routes.ts` files; role checks come
 * next via `middlewares/authorize.ts`.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw AppError.unauthorized(
        "Missing or malformed Authorization header — expected `Bearer <token>`.",
      );
    }

    const user = await verifyToken(token);
    if (!user) {
      throw AppError.unauthorized(
        "Invalid or expired session token. Please sign in again.",
      );
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Best-effort identity attachment for routes that accept BOTH guests and
 * signed-in customers (FR-090 — the assistant is `public/customer`, OPEN-13).
 *
 * Identical verification to `requireAuth`, but a missing, malformed or
 * expired token is never an error: `req.user` simply stays unset so the
 * request proceeds as a guest. Used only to key rate limits per user — no
 * authorization decision is ever made from it.
 */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (token) {
      const user = await verifyToken(token);
      if (user) req.user = user;
    }
  } catch {
    // Guest access: an unreadable token must never block the request.
  }
  next();
};
