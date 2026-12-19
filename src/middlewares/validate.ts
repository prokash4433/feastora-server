/**
 * Request validation middleware — zod parsing at the edge of each module.
 *
 * Planned (Stage 3): `validate({ body?, query?, params? })` parses the request
 * with the schemas from `<module>.validation.ts`; a `ZodError` is rendered by
 * `middlewares/error-handler.ts` as 400 `VALIDATION_ERROR` with field-level
 * `details` (FR-102, api-documentation §1.5). Amounts, statuses and roles are
 * never accepted from the client (FR-086).
 *
 * Skeleton only — exports nothing yet.
 */
export {};
