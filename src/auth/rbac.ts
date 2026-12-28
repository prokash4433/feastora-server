import type { Role } from "../types/index.js";

/**
 * Role-based access control (CH-2) — the permission matrix from
 * feastora-docs/user-roles-and-permissions.md §2 (FR-017).
 *
 * Design rules:
 *  - Roles come only from the verified JWT (`auth/session.ts`) — a request
 *    body can never carry one (FR-014).
 *  - The matrix is *deny by default*: a capability that is not listed for a
 *    role is denied, including everything the doc marks ❌ (a manager never
 *    marks bookings Paid — FR-067 — because `payment:*` is absent here).
 *  - Ownership is not part of this matrix: `middlewares/authorize.ts#
 *    ownsResource` performs the fine-grained check per resource (doc §4).
 */

/** One capability from the permission matrix (doc §2). */
export type Permission =
  // Own account — every role manages only itself
  | "profile:read:own"
  | "profile:update:own"
  | "business:update:own"
  // Shared customer-facing surface
  | "package:read"
  | "booking:create"
  | "booking:read:own"
  | "booking:cancel:own"
  | "payment:create:own"
  | "payment:read:own"
  // Catering manager — scoped to their own business
  | "package:create"
  | "package:read:own"
  | "package:update:own"
  | "package:delete:own"
  | "booking:read:managed"
  | "booking:respond"
  | "event:update"
  | "revenue:read:own"
  // Admin — platform-wide
  | "analytics:read"
  | "user:read"
  | "user:manage"
  | "manager:manage"
  | "category:manage"
  | "package:manage:all"
  | "booking:read:all"
  | "booking:manage:all"
  | "transaction:read:all";

const CUSTOMER_PERMISSIONS: readonly Permission[] = [
  "profile:read:own",
  "profile:update:own",
  "package:read",
  "booking:create",
  "booking:read:own",
  "booking:cancel:own",
  "payment:create:own",
  "payment:read:own",
];

const MANAGER_PERMISSIONS: readonly Permission[] = [
  // A catering manager keeps the customer capabilities for their own account…
  ...CUSTOMER_PERMISSIONS,
  "business:update:own",
  // …plus full CRUD over their own business (doc §2.3: other business ❌)
  "package:create",
  "package:read:own",
  "package:update:own",
  "package:delete:own",
  "booking:read:managed",
  "booking:respond",
  "event:update",
  "revenue:read:own",
];

const ADMIN_PERMISSIONS: readonly Permission[] = [
  // Platform operator (doc §2.4) — profile capabilities only for self
  "profile:read:own",
  "profile:update:own",
  "analytics:read",
  "user:read",
  "user:manage",
  "manager:manage",
  "category:manage",
  "package:manage:all",
  "booking:read:all",
  "booking:manage:all",
  "transaction:read:all",
];

/** The full role → permission matrix (FR-017). */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  customer: CUSTOMER_PERMISSIONS,
  manager: MANAGER_PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
};

/** Type guard for role values found in tokens or documents. */
export function isRole(value: unknown): value is Role {
  return value === "customer" || value === "manager" || value === "admin";
}

/** Coarse authorization question used by services and `requireRole`. */
export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
