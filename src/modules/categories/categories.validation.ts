/**
 * Zod schemas for the categories endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-023, FR-074, FR-102
 * Planned in: Stage 2 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   createCategorySchema   POST   /admin/categories       (name, slug, description, image, isActive)
   updateCategorySchema   PATCH  /admin/categories/:id   (partial)
   — name/slug uniqueness is enforced in the service, not the schema
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
