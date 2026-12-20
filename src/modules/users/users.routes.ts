import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
import { notImplemented } from "../../utils/not-implemented.js";
import { changeUserRoleHandler, getMe } from "./users.controller.js";

/**
 * User & profile endpoints — feastora-docs/api-documentation.md §3.6.
 * Mounted at `/api/v1` (see app.ts).
 *
 * Every route here sits behind the CH-2 middleware chain:
 * `requireAuth` (JWT → req.user) then, for `/admin/*`, `requireRole("admin")`.
 * Role and status changes are admin-only and never self-serviceable
 * (FR-014, CH-2). Remaining 501 stubs are replaced as their stages land
 * (FR-055, FR-069, FR-071, FR-072).
 */
export const usersRouter: Router = Router();

// Authenticated profile (FR-055, FR-069)
usersRouter.get("/users/me", requireAuth, getMe);
usersRouter.patch(
  "/users/me",
  requireAuth,
  notImplemented("PATCH", "/users/me", "planned in Stage 2"),
);
usersRouter.patch(
  "/users/me/business",
  requireAuth,
  notImplemented("PATCH", "/users/me/business", "planned in Stage 2"),
);

// Admin user management (FR-072, FR-014)
usersRouter.get(
  "/admin/users",
  requireAuth,
  requireRole("admin"),
  notImplemented("GET", "/admin/users", "planned in Stage 2"),
);
usersRouter.patch(
  "/admin/users/:id/role",
  requireAuth,
  requireRole("admin"),
  changeUserRoleHandler,
);

// Admin manager management (FR-071, OPEN-10)
usersRouter.get(
  "/admin/managers",
  requireAuth,
  requireRole("admin"),
  notImplemented("GET", "/admin/managers", "planned in Stage 2"),
);
usersRouter.post(
  "/admin/managers",
  requireAuth,
  requireRole("admin"),
  notImplemented("POST", "/admin/managers", "planned in Stage 2"),
);
usersRouter.patch(
  "/admin/managers/:id/status",
  requireAuth,
  requireRole("admin"),
  notImplemented("PATCH", "/admin/managers/:id/status", "planned in Stage 2"),
);
