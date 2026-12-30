import cors from "cors";
import express, { Router, type Express } from "express";
import helmet from "helmet";
import path from "node:path";
import { corsOptions } from "./config/cors.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFoundHandler } from "./middlewares/not-found.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { bookingsRouter } from "./modules/bookings/bookings.routes.js";
import { categoriesRouter } from "./modules/categories/categories.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { notificationsRouter } from "./modules/notifications/notifications.routes.js";
import { packagesRouter } from "./modules/packages/packages.routes.js";
import { paymentsRouter } from "./modules/payments/payments.routes.js";
import { reviewsRouter } from "./modules/reviews/reviews.routes.js";
import { uploadsRouter } from "./modules/uploads/uploads.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";

/**
 * Express application assembly.
 *
 * Layering rule: this file only wires middleware and mounts routers —
 * business logic lives in the feature services (`*.service.ts`), HTTP
 * translation in `*.controller.ts`, routing in `*.routes.ts`, data access in
 * `*.repository.ts` and payload schemas in `*.validation.ts`.
 *
 * Every module router is composed under a single `/api/v1` mount and owns its
 * full paths (e.g. `/admin/categories` belongs to the categories module,
 * `/manager/packages` to the packages module).
 */
export function createApp(): Express {
  const app = express();

  app.set("trust proxy", 1);

  // Access log (deployment-plan §10): method, path, status, duration, and the
  // headers needed to diagnose browser-side failures (origin/referer/cookie
  // size). Never logs Authorization or bodies — tokens stay out of the log.
  app.use((req, res, next) => {
    const started = Date.now();
    res.on("finish", () => {
      console.log(
        `[http] ${req.method} ${req.originalUrl} -> ${res.statusCode} ${Date.now() - started}ms` +
          ` origin=${req.headers.origin ?? "-"} referer=${req.headers.referer ?? "-"}` +
          ` cookieBytes=${(req.headers.cookie ?? "").length}`,
      );
    });
    next();
  });

  // Cross-cutting security & parsing
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors(corsOptions));
  // Stripe webhook: capture the RAW bytes for HMAC signature verification
  // (FR-084). This MUST run before `express.json` and must match any content
  // type — re-serialising the body would change the bytes and every signature
  // check would fail.
  app.use("/api/v1/payments/webhook", express.raw({ type: "*/*" }));
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));
  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  // Public info route (no auth required) — also the deploy runbook's first
  // smoke test ("GET / returns the Feastora API banner").
  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Feastora API",
      data: {
        service: "feastora-server",
        version: process.env.npm_package_version ?? "0.1.0",
        environment: env.NODE_ENV,
        health: "/api/v1/health",
        apiBase: "/api/v1",
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Feature routers — one module per bounded context, one mount point
  const apiRouter = Router();
  apiRouter.use(adminRouter);
  apiRouter.use(notificationsRouter);
  apiRouter.use(healthRouter);
  apiRouter.use(categoriesRouter);
  apiRouter.use(packagesRouter);
  apiRouter.use(bookingsRouter);
  apiRouter.use(paymentsRouter);
  apiRouter.use(usersRouter);
  apiRouter.use(analyticsRouter);
  apiRouter.use(aiRouter);
  apiRouter.use(reviewsRouter);
  apiRouter.use(uploadsRouter);
  app.use("/api/v1", apiRouter);

  // Short-form alias for the assistant only: `POST /api/ai/chat` (the
  // canonical path stays `/api/v1/ai/chat`, api-documentation §3.9). The
  // `/api/v1` mount above never matches `/api/...`, so the two cannot
  // collide; the AI router owns exactly one route.
  app.use("/api", aiRouter);

  // Fallbacks
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
export default createApp;
