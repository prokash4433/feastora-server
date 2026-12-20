/**
 * Shared server types — one place for shapes that cross module boundaries
 * (feastora-docs/coding-conventions.md §3: DTOs live `src/types` on the
 * client and next to the module on the server; truly shared ones go here).
 *
 * Implemented in Stage 2 (auth):
 *   Role, AccountStatus   user-roles-and-permissions.md §1 (FR-017)
 *   SessionUser           the verified JWT payload (CH-2)
 *
 * Planned (Stage 3+):
 *   BusinessProfile       attached to the user document (FR-055)
 *   BookingStatus, EventStatus, PaymentStatus  database-design §2.4–2.5
 */

/** The three platform roles. Never accepted from a request body (FR-014). */
export type Role = "customer" | "manager" | "admin";

/** Account lifecycle state — manager deactivation uses it (FR-071, OPEN-10). */
export type AccountStatus = "active" | "suspended";

/**
 * Authenticated identity resolved from a verified Better Auth JWT (CH-2).
 * Attached to `req.user` by `middlewares/authenticate.ts#requireAuth`.
 */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: Role;
}
