import { createRemoteJWKSet, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { isRole } from "./rbac.js";
import type { SessionUser } from "../types/index.js";

/**
 * JWT session core (CH-2) — the server side of authentication.
 *
 * Better Auth (running inside the Next.js app) signs asymmetric EdDSA JWTs
 * and publishes the public keys at `{BETTER_AUTH_URL}/api/auth/jwks`. This
 * module verifies a bearer token against that JWKS — no shared secret and no
 * database round-trip, so verification works even while MongoDB is down:
 *
 *   extractBearerToken(header)  "Bearer <jwt>" → token | null
 *   verifyToken(token)          → SessionUser | null   (never throws)
 *
 * Issuer and audience are pinned to `BETTER_AUTH_URL`, which must equal the
 * client's `NEXT_PUBLIC_APP_URL` (feastora-docs/technical-decisions.md AD-007).
 * Verification fails closed: any error (expired, tampered, wrong algorithm,
 * JWKS unreachable) resolves to `null` and `requireAuth` answers 401.
 */

/** Algorithms Better Auth may sign with (default key type: EdDSA — see jwt plugin). */
const ALLOWED_ALGORITHMS = ["EdDSA"];
/** Small allowance for clock skew between the two apps, in seconds. */
const CLOCK_TOLERANCE_SECONDS = 5;

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksUrl = "";

/** Lazily created + memoized JWKS client (jose caches keys with cooldowns). */
function getJwks(): ReturnType<typeof createRemoteJWKSet> {
  const url = `${env.betterAuthUrl}/api/auth/jwks`;
  if (!jwks || jwksUrl !== url) {
    jwksUrl = url;
    jwks = createRemoteJWKSet(new URL(url));
  }
  return jwks;
}

/**
 * Pull the token out of an `Authorization: Bearer <jwt>` header.
 * Case-insensitive scheme, exactly one token, anything else → `null`.
 */
export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

/**
 * Verify a Better Auth JWT and resolve the identity it carries.
 * Returns `null` for every failure mode — callers treat that as 401.
 */
export async function verifyToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: env.betterAuthUrl,
      audience: env.betterAuthUrl,
      algorithms: ALLOWED_ALGORITHMS,
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
    });

    // The subject is the Better Auth user id — mandatory.
    if (typeof payload.sub !== "string" || payload.sub.length === 0) return null;

    return {
      id: payload.sub,
      name: typeof payload.name === "string" ? payload.name : "",
      email: typeof payload.email === "string" ? payload.email : "",
      image: typeof payload.image === "string" ? payload.image : null,
      // Fail closed (FR-013): an unknown/absent role behaves as customer.
      role: isRole(payload.role) ? payload.role : "customer",
    };
  } catch {
    return null;
  }
}
