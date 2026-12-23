import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
import { notImplemented } from "../../utils/not-implemented.js";
import {
  changeUserRoleHandler,
  getMe,
  updateBusinessHandler,
  updateMeHandler,
} from "./users.controller.js";

 
export const usersRouter: Router = Router();

// Authenticated profile (FR-055, FR-069)
usersRouter.get("/users/me", requireAuth, getMe);
usersRouter.patch("/users/me", requireAuth, updateMeHandler);
usersRouter.patch(
  "/users/me/business",
  requireAuth,
  requireRole("manager", "admin"),
  updateBusinessHandler,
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
