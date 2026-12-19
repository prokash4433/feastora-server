/**
 * Data access for the `reviews (planned)` collection(s) —
 * database-design.md 2.6.
 *
 * Requirements: FR-025, workflow step 11
 * Planned in: scope pending OPEN-06 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   create() / findByPackage() / findByBooking()
   findByBooking() enforces the uniqueness rule once OPEN-06 is confirmed
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
