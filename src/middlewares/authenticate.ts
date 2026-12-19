/**
 * Authentication middleware (CH-2) — `requireAuth`.
 *
 * Planned (Stage 2): reads `Authorization: Bearer <JWT>`, delegates to
 * `auth/session.ts#verifyToken`, attaches `req.user`, and answers 401
 * (`UNAUTHORIZED`) otherwise (api-documentation §1.3).
 *
 * Skeleton only — exports nothing until the JWT flow lands, so the stub can
 * never be mounted by accident.
 */
export {};
