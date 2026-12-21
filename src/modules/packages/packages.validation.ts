import { z } from "zod";

/**
 * Zod schemas for the packages endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-030–FR-034, CH-1
 * Implemented: Stage 3 public browsing (list + facets). Manager/admin write
 * schemas (FR-061–FR-063, FR-073) are added with their stages.
 */

/** `?minPrice=` (empty string) must read as "not set", not as 0. */
const emptyToUndefined = (value: unknown): unknown => (value === "" ? undefined : value);

const optionalAmount = z.preprocess(
  emptyToUndefined,
  z.coerce.number().min(0, "Price must be 0 or greater").optional(),
);

/**
 * Query for `GET /packages` — every control of the All Packages page runs
 * as a backend query (CH-1): name search, category slugs, price range,
 * price sorting and pagination.
 *
 * `category` accepts comma-separated slugs (`category=wedding,corporate`)
 * because the reference design filters with checkboxes (multi-select).
 */
export const listPackagesQuerySchema = z.object({
  q: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(100, "Search must be 100 characters or fewer").optional(),
  ),
  category: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(300)
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((slug) => slug.trim())
          .filter(Boolean),
      ),
  ),
  minPrice: optionalAmount,
  maxPrice: optionalAmount,
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(["newest", "price_asc", "price_desc"]).optional(),
  ),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).optional()),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).optional(),
  ),
});

export type ListPackagesQuery = z.infer<typeof listPackagesQuerySchema>;
