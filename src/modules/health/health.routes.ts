import { Router } from "express";
import { getHealth } from "./health.controller.js";

/**
 * GET /api/v1/health
 * Public liveness/readiness probe used by deployment platforms and tests.
 * Mounted with the other module routers at `/api/v1` (see app.ts).
 */
export const healthRouter: Router = Router();

healthRouter.get("/health", getHealth);
