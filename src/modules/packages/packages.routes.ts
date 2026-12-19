import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * Package endpoints — feastora-docs/api-documentation.md §3.2 (public),
 * §3.3 (manager CRUD) and §3.7 (admin oversight).
 * Mounted at `/api/v1` (see app.ts).
 *
 * Replace each 501 stub with routes → controller → service → repository when
 * Stage 3 lands (FR-021, FR-030–FR-041, FR-061–FR-063, FR-073). Public list
 * runs the backend-driven search/filter/sort/pagination of CH-1.
 */
export const packagesRouter: Router = Router();

// Public browsing (CH-1) — specific paths before `/packages/:id`
packagesRouter.get("/packages", notImplemented("GET", "/packages", "planned in Stage 3"));
packagesRouter.get(
  "/packages/featured",
  notImplemented("GET", "/packages/featured", "planned in Stage 3"),
);
packagesRouter.get(
  "/packages/:id",
  notImplemented("GET", "/packages/:id", "planned in Stage 3"),
);

// Manager CRUD with inline menu items (FR-061–FR-063)
packagesRouter.get(
  "/manager/packages",
  notImplemented("GET", "/manager/packages", "planned in Stage 3"),
);
packagesRouter.post(
  "/manager/packages",
  notImplemented("POST", "/manager/packages", "planned in Stage 3"),
);
packagesRouter.patch(
  "/manager/packages/:id",
  notImplemented("PATCH", "/manager/packages/:id", "planned in Stage 3"),
);
packagesRouter.delete(
  "/manager/packages/:id",
  notImplemented("DELETE", "/manager/packages/:id", "planned in Stage 3"),
);

// Admin oversight (FR-073)
packagesRouter.get(
  "/admin/packages",
  notImplemented("GET", "/admin/packages", "planned in Stage 3"),
);
packagesRouter.patch(
  "/admin/packages/:id",
  notImplemented("PATCH", "/admin/packages/:id", "planned in Stage 3"),
);
