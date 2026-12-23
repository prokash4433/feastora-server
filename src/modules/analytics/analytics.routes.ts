import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
import { notImplemented } from "../../utils/not-implemented.js";
import { getManagerAnalyticsHandler } from "./analytics.controller.js";

/**
 * Analytics endpoints — feastora-docs/api-documentation.md §3.8 (CH-3).
 * Mounted at `/api/v1` (see app.ts).
 */
export const analyticsRouter: Router = Router();

analyticsRouter.get(
  "/analytics/customer",
  notImplemented("GET", "/analytics/customer", "planned in Stage 6"),
);
analyticsRouter.get(
  "/analytics/manager",
  requireAuth,
  requireRole("manager", "admin"),
  getManagerAnalyticsHandler,
);
analyticsRouter.get(
  "/analytics/admin",
  notImplemented("GET", "/analytics/admin", "planned in Stage 6"),
);
