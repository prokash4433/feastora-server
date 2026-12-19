/**
 * Data access for the `reads packages (grounding), no writes` collection(s) —
 * database-design.md —.
 *
 * Requirements: FR-090–FR-093, OPEN-13
 * Planned in: Stage 7 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
   findPackageContext() pulls live package/menu data so Gemini answers are
   grounded in the real catalogue (FR-092); no Gemini key ever leaves the server
 *
 * The repository is the only layer that touches Mongoose models, and every
 * query is filtered by the caller's identity before execution (CH-2).
 * Skeleton only.
 */
export {};
