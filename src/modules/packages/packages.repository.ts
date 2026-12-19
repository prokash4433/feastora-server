/**
 * Data access for the `packages` collection(s) —
 * database-design.md 2.3.
 *
 * Requirements: FR-021, FR-030–FR-041, FR-061–FR-063, FR-073, CH-1
 * Planned in: Stage 3 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   findPage()              backend-driven search/filter/sort/pagination (CH-1)
   findFeatured() / findById() / findByManager()
   create() / update() / softDelete()    — soft delete when bookings exist (FR-063)
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
