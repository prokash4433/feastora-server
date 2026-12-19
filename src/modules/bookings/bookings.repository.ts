/**
 * Data access for the `bookings` collection(s) —
 * database-design.md 2.4.
 *
 * Requirements: FR-040, FR-052–FR-054, FR-064–FR-066, FR-075
 * Planned in: Stages 3–4 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   create() / findById()    every read scoped by customerId/managerId (CH-2)
   findByCustomer() / findByManager() / findAll(filters)
   updateStatus()           only service-layer transitions reach here (FR-066)
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
