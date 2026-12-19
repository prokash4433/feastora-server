import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { healthRouter } from "./modules/health/health.routes.js";

/**
 * Express application assembly.
 *
 * Layering rule: this file only wires middleware and mounts routers —
 * business logic lives in the feature services (`*.service.ts`), HTTP
 * translation in `*.controller.ts`, and routing in `*.routes.ts`.
 */
export function createApp(): Express {
  const app = express();

  app.set("trust proxy", 1);

  // Cross-cutting security & parsing
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  // Public info route (no auth required)
  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Feastora API",
      data: { version: "0.1.0", apiVersion: "v1", docs: "/api/v1" },
    });
  });

  // Feature routers — one mount point per module
  app.use("/api/v1/health", healthRouter);

  // Fallbacks
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
