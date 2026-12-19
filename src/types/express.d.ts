/**
 * Express type augmentation (CH-2).
 *
 * Planned (Stage 2): once `auth/session.ts` verifies JWTs, every request
 * carries the authenticated identity:
 *
 *   declare global {
 *     namespace Express {
 *       interface Request {
 *         user?: SessionUser;
 *       }
 *     }
 *   }
 *
 * Until then `middlewares/authenticate.ts` exports nothing, so there is no
 * `req.user` to type. Skeleton only.
 */
export {};
