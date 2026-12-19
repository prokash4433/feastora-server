/**
 * Zod schemas for the payments endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-052, FR-068, FR-076, FR-081–FR-086
 * Planned in: Stages 3–5 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   checkoutSchema           bookingId only — the amount is read from the
                            booking document, never from the client (FR-086)
   listPaymentsQuerySchema  status, dateFrom, dateTo, managerId
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
