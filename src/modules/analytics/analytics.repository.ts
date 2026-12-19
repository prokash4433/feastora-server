/**
 * Data access for the `bookings, payments, packages, user (aggregations)` collection(s) —
 * database-design.md §4 query patterns.
 *
 * Requirements: FR-050, FR-060, FR-070, CH-3
 * Planned in: Stage 6 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   customerSummary()   $facet over bookings + payments for one customer
   managerSummary()    revenue, awaiting payment, monthly series
   adminSummary()      platform totals, status distribution, popular packages
   All pipelines run in MongoDB — the client never aggregates (CH-3)
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
