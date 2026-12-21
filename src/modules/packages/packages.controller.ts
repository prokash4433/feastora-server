import type { RequestHandler } from "express";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { getCatalogFacets, listPackages } from "./packages.service.js";
import { listPackagesQuerySchema } from "./packages.validation.js";

/**
 * HTTP translation for the packages module — routes stay declarative,
 * services hold the rules, repositories hold the queries (app.ts layering
 * rule). Query strings are parsed with zod here; a `ZodError` surfaces as
 * 400 `VALIDATION_ERROR` through `middlewares/error-handler.ts`.
 */

/**
 * GET /packages — the public catalogue behind the All Packages page.
 * Name search, category slugs, price range, price sorting and pagination
 * are all backend queries (FR-031–FR-034, CH-1).
 */
export const listPackagesHandler: RequestHandler = asyncHandler(async (req, res) => {
  const query = listPackagesQuerySchema.parse(req.query);
  const result = await listPackages(query);
  sendSuccess(res, result, "OK");
});

/**
 * GET /packages/facets — aggregated sidebar data: active categories with
 * package counts, catalogue-wide price bounds and the total package count
 * (FR-032, FR-034). No params: the counts always describe the whole
 * catalogue, independent of the current filter combination.
 */
export const getPackageFacetsHandler: RequestHandler = asyncHandler(async (_req, res) => {
  const facets = await getCatalogFacets();
  sendSuccess(res, facets, "OK");
});
