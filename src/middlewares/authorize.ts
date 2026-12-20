import type { RequestHandler } from "express";
import { AppError } from "../utils/app-error.js";
import type { Role } from "../types/index.js";

/**
 * Authorization middleware (CH-2) — coarse role gates plus the ownership
 * predicate used by services for fine-grained checks
 * (feastora-docs/user-roles-and-permissions.md §4, FR-017).
 *
 * `requireRole` is the middle link of the chain:
 *
 *   requireAuth → requireRole(...) → service-layer ownsResource(...)
 *
 * A request without `req.user` is treated as unauthenticated (401), a request
 * with the wrong role as forbidden (403 FORBIDDEN) — both rendered by the
 * global error handler in the uniform envelope.
 */

/**
 * Allow only the listed roles through. Always mount `requireAuth` first:
 * this middleware assumes the JWT has already been verified (FR-014 — roles
 * are read from the token, never from the request).
 */
export function requireRole(...roles: Role[]): RequestHandler {
  const allowed = new Set(roles);
  return (req, _res, next) => {
    const user = req.user;
    if (!user) {
      next(AppError.unauthorized());
      return;
    }
    if (!allowed.has(user.role)) {
      const expected = roles.map((role) => `"${role}"`).join(" or ");
      next(AppError.forbidden(`This action requires the ${expected} role.`));
      return;
    }
    next();
  };
}

/** Shorthands for the three role gates (doc §4 flowchart). */
export const requireCustomer = requireRole("customer");
export const requireManager = requireRole("manager");
export const requireAdmin = requireRole("admin");

/**
 * Fine-grained check: does the caller own the resource? Used inside services
 * before reading or mutating anything user-scoped (a customer's booking, a
 * manager's package) — a mismatch becomes 403 FORBIDDEN (doc §4).
 *
 *   if (!ownsResource(req.user.id, booking.customerId)) throw AppError.forbidden();
 */
export function ownsResource(
  currentUserId: string,
  ownerUserId: string | null | undefined,
): boolean {
  return (
    typeof ownerUserId === "string" &&
    ownerUserId.length > 0 &&
    ownerUserId === currentUserId
  );
}
