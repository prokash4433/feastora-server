import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";
import { getPackageFacetsHandler, listPackagesHandler } from "./packages.controller.js";

/**
 * Package endpoints — feastora-docs/api-documentation.md §3.2 (public),
 * §3.3 (manager CRUD) and §3.7 (admin oversight).
 * Mounted at `/api/v1` (see app.ts).
 *
 * Implemented (Stage 3 — All Catering Packages page):
 *   GET /packages          public list with backend search/filter/sort/page (CH-1)
 *   GET /packages/facets   public filter sidebar: category counts + price bounds
 *
 * Remaining 501 stubs are replaced as their stages land (FR-021 featured,
 * FR-040 detail, FR-061–FR-063 manager CRUD, FR-073 admin oversight).
 */
export const packagesRouter: Router = Router();

// Public browsing (CH-1) — specific paths before `/packages/:id`
packagesRouter.get("/packages", listPackagesHandler);
packagesRouter.get("/packages/facets", getPackageFacetsHandler);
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
