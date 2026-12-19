/**
 * Zod schemas for the reviews endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-025, workflow step 11
 * Planned in: scope pending OPEN-06 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   submitReviewSchema   bookingId, rating (1–5), comment — planned shape from
                        database-design §2.6; one review per completed booking
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
