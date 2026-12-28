import type { Request, RequestHandler } from "express";
import { AppError } from "../utils/app-error.js";

/**
 * In-memory fixed-window rate limiter (NFR: abuse protection).
 *
 * Applied to the payment endpoints that cost real work — checkout creation
 * hits Stripe, history/booking reads hit MongoDB (see
 * `modules/payments/payments.routes.ts`). The Stripe webhook is *not*
 * rate-limited: it is server-to-server, signature-verified, and must accept
 * Stripe's retries without dropping events.
 *
 * Design notes:
 *  - Key = route prefix + client IP + authenticated user id, so one noisy
 *    user cannot starve everyone behind the same NAT (and an unauthenticated
 *    flood is still capped per IP).
 *  - Windows are pruned lazily on access; a timer is avoided so the limiter
 *    never keeps the process alive.
 *  - Storage is per-process. On multi-instance deployments (Vercel serverless)
 *    each instance enforces its own budget — good enough for abuse damping;
 *    strict global limits would need Redis (documented in feastora-docs).
 *
 * Answers `429` with the standard envelope and code `RATE_LIMITED`.
 */
interface WindowEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, WindowEntry>();

/** Drop expired windows occasionally so the map cannot grow without bound. */
function prune(now: number): void {
  if (buckets.size < 5_000) return;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

export interface RateLimitOptions {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Maximum requests per window per key. */
  max: number;
  /** Namespace so different routes never share a counter. */
  keyPrefix: string;
}

export function rateLimit(options: RateLimitOptions): RequestHandler {
  const { windowMs, max, keyPrefix } = options;

  return (req: Request, _res, next) => {
    const now = Date.now();
    const userId = req.user?.id ?? "anon";
    const key = `${keyPrefix}:${req.ip ?? "unknown"}:${userId}`;

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (buckets.size % 500 === 0) prune(now);
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      next(
        new AppError(
          429,
          `Too many requests — please retry in ${retryAfterSeconds}s.`,
          "RATE_LIMITED",
        ),
      );
      return;
    }
    next();
  };
}

/** Test hook: clear every window (unit tests only). */
export function resetRateLimits(): void {
  buckets.clear();
}
