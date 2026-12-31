import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
import { notImplemented } from "../../utils/not-implemented.js";
import {
  createManagerPackageHandler,
  deleteManagerPackageHandler,
  getManagerPackageByIdHandler,
  getPackageByIdHandler,
  getPackageFacetsHandler,
  getPackageMenuItemsHandler,
  getPackageSaveStatusHandler,
  listManagerPackagesHandler,
  listPackagesHandler,
  savePackageHandler,
  unsavePackageHandler,
  updateManagerPackageHandler,
} from "./packages.controller.js";

export const packagesRouter: Router = Router();

// Public catalogue browsing & details
packagesRouter.get("/packages", listPackagesHandler);
packagesRouter.get("/packages/facets", getPackageFacetsHandler);
packagesRouter.get(
  "/packages/featured",
  notImplemented("GET", "/packages/featured", "planned in Stage 3"),
);
packagesRouter.get("/packages/:id/menu-items", requireAuth, getPackageMenuItemsHandler);
packagesRouter.get("/packages/:id/save-status", requireAuth, getPackageSaveStatusHandler);
packagesRouter.post("/packages/:id/save", requireAuth, savePackageHandler);
packagesRouter.delete("/packages/:id/save", requireAuth, unsavePackageHandler);
packagesRouter.get("/packages/:id", requireAuth, getPackageByIdHandler);
// Package deletion (FR-063): manager/admin only, owner-checked in the
// service, booking-safe (archives instead of deleting when bookings exist).
packagesRouter.delete(
  "/packages/:id",
  requireAuth,
  requireRole("manager", "admin"),
  deleteManagerPackageHandler,
);

// Manager CRUD with inline menu items (FR-061–FR-063)
packagesRouter.get(
  "/manager/packages",
  requireAuth,
  requireRole("manager", "admin"),
  listManagerPackagesHandler,
);
packagesRouter.get(
  "/manager/packages/:id",
  requireAuth,
  requireRole("manager", "admin"),
  getManagerPackageByIdHandler,
);
packagesRouter.post(
  "/manager/packages",
  requireAuth,
  requireRole("manager", "admin"),
  createManagerPackageHandler,
);
packagesRouter.patch(
  "/manager/packages/:id",
  requireAuth,
  requireRole("manager", "admin"),
  updateManagerPackageHandler,
);
packagesRouter.delete(
  "/manager/packages/:id",
  requireAuth,
  requireRole("manager", "admin"),
  deleteManagerPackageHandler,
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
