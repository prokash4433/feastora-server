/**
 * Data access for the `payments` collection(s) —
 * database-design.md 2.5.
 *
 * Requirements: FR-052, FR-068, FR-076, FR-081–FR-086
 * Planned in: Stages 3–5 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   create() / findById() / findByBooking()
   findByTransactionId()    idempotency lookups (FR-083, FR-084)
   markPaid() / markFailed()  status flips only after webhook verification
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
