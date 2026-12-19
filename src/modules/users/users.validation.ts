/**
 * Zod schemas for the users endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-014, FR-055, FR-069, FR-071, FR-072
 * Planned in: Stage 2 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   updateProfileSchema      name, phone, address, image
   updateBusinessSchema     business { name, description, contactNumber, address, image }
   roleSchema / managerStatusSchema   admin-only writes (FR-014)
   listUsersQuerySchema     q (name or email), role, status
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
