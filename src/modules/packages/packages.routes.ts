import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { notImplemented } from "../../utils/not-implemented.js";
import {
  getPackageByIdHandler,
  getPackageFacetsHandler,
  getPackageMenuItemsHandler,
  getPackageSaveStatusHandler,
  listPackagesHandler,
  savePackageHandler,
  unsavePackageHandler,
} from "./packages.controller.js";

export const packagesRouter: Router = Router();

// Public catalogue browsing & details
packagesRouter.get("/packages", listPackagesHandler);
packagesRouter.get("/packages/facets", getPackageFacetsHandler);
packagesRouter.get(
  "/packages/featured",
  notImplemented("GET", "/packages/featured", "planned in Stage 3"),
);
packagesRouter.get("/packages/:id/menu-items", getPackageMenuItemsHandler);
packagesRouter.get("/packages/:id/save-status", requireAuth, getPackageSaveStatusHandler);
packagesRouter.post("/packages/:id/save", requireAuth, savePackageHandler);
packagesRouter.delete("/packages/:id/save", requireAuth, unsavePackageHandler);
packagesRouter.get("/packages/:id", getPackageByIdHandler);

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
