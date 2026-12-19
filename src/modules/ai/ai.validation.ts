/**
 * Zod schemas for the ai endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-090–FR-093, OPEN-13
 * Planned in: Stage 7 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   chatSchema           messages: { role: 'user' | 'assistant', content: string }[]
                        plus optional context — mirrors api-documentation §3.9
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
