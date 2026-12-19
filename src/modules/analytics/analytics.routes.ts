import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * Analytics endpoints — feastora-docs/api-documentation.md §3.8 (CH-3).
 * Mounted at `/api/v1` (see app.ts).
 *
 * Every aggregation runs here in MongoDB `$facet`/`$group` pipelines — the
 * client only renders the result (FR-050, FR-060, FR-070, database-design §4).
 * Replace the 501 stubs when Stage 6 lands.
 */
export const analyticsRouter: Router = Router();

analyticsRouter.get(
  "/analytics/customer",
  notImplemented("GET", "/analytics/customer", "planned in Stage 6"),
);
analyticsRouter.get(
  "/analytics/manager",
  notImplemented("GET", "/analytics/manager", "planned in Stage 6"),
);
analyticsRouter.get(
  "/analytics/admin",
  notImplemented("GET", "/analytics/admin", "planned in Stage 6"),
);
