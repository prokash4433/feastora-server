import { Router } from "express";
import { getHealth } from "./health.controller.js";

/**
 * GET /api/v1/health
 * Public liveness/readiness probe used by deployment platforms and tests.
 */
export const healthRouter: Router = Router();

healthRouter.get("/", getHealth);
