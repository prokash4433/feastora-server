/**
 * Data access for the `categories` collection(s) —
 * database-design.md 2.2.
 *
 * Requirements: FR-023, FR-074, FR-102
 * Planned in: Stage 2 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   findActive()           public listing (home + package filters)
   findById() / findBySlug()
   create() / update() / softDisable()   — soft disable keeps existing packages valid
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
