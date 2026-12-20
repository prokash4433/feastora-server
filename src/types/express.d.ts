import type { SessionUser } from "./index.js";

/**
 * Express type augmentation (CH-2).
 *
 * Once `auth/session.ts` verifies JWTs, every request that passes
 * `middlewares/authenticate.ts#requireAuth` carries the authenticated
 * identity on `req.user` — typed as optional because only guarded routes
 * are guaranteed to have it (defensive reads remain necessary).
 */
declare global {
  namespace Express {
    interface Request {
      /** Verified JWT identity — set by `requireAuth`, never from a body. */
      user?: SessionUser;
    }
  }
}

export {};
