/**
 * Data access for the `user (Better Auth) + profile fields` collection(s) —
 * database-design.md 2.1.
 *
 * Requirements: FR-014, FR-055, FR-069, FR-071, FR-072
 * Planned in: Stage 2 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   findById() / findByEmail()
   updateProfile() / updateBusiness()
   setRole() / setStatus()  role changes are never self-serviceable (CH-2)
   listUsers() / listManagers()  with package/booking counts (FR-071)
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
