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
 *   BookingStatus, EventStatus  database-design §2.4–2.5
 */

/**
 * Transaction lifecycle stored on the `payments` collection. Transitions
 * happen only through server-side Stripe verification (webhook signature +
 * API retrieval) — never from a client request (FR-084).
 *
 *   Pending → Paid → Refunded
 *   Pending → Failed            (card declined, session expired, …)
 */
export type PaymentStatus = "Pending" | "Paid" | "Failed" | "Refunded";

/**
 * The booking's *own* payment field — deliberately separate from the
 * transaction status above. A booking stays `Completed` when a payment
 * fails; only a verified success flips `Unpaid → Paid`, and only a verified
 * Stripe refund flips it to `Refunded`.
 */
export type BookingPaymentStatus = "Unpaid" | "Paid" | "Failed" | "Refunded";

/** Booking lifecycle (`bookingStatus` on the `bookings` collection). */
export type BookingStatus =
  | "Pending"
  | "Confirmed"
  | "Preparation"
  | "In Progress"
  | "Completed"
  | "Rejected"
  | "Cancelled";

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
