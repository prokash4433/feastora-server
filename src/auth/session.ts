/**
 * JWT session core (CH-2) — the server side of authentication.
 *
 * Better Auth (running in the Next.js app) issues the JWT; this module will
 * verify it and resolve the `SessionUser` for every request:
 *
 *   Planned (Stage 2): verifyToken(token) → SessionUser | null
 *   Secret: BETTER_AUTH_SECRET (reserved in .env.example, validated in env.ts)
 *
 * Express glue lives in `middlewares/authenticate.ts`; the role matrix in
 * `auth/rbac.ts`. Skeleton only — no verification is implemented yet.
 */
export {};
