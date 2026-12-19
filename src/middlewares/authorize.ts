/**
 * Authorization middleware (CH-2) — `requireRole(...roles)` and
 * ownership checks.
 *
 * Planned (Stage 2): wraps `auth/rbac.ts`; answers 403 (`FORBIDDEN`) for the
 * wrong role or a resource the caller does not own (api-documentation §1.2).
 * Applied per route in the module `*.routes.ts` files.
 *
 * Skeleton only — exports nothing until RBAC lands.
 */
export {};
