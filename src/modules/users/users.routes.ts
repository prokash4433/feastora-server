import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * User & profile endpoints — feastora-docs/api-documentation.md §3.6.
 * Mounted at `/api/v1` (see app.ts).
 *
 * Replace each 501 stub with routes → controller → service → repository when
 * Stage 2 lands (FR-014, FR-055, FR-069, FR-071, FR-072). Role and status
 * changes are admin-only and never self-serviceable (FR-014, CH-2).
 */
export const usersRouter: Router = Router();

// Authenticated profile (FR-055, FR-069)
usersRouter.get("/users/me", notImplemented("GET", "/users/me", "planned in Stage 2"));
usersRouter.patch(
  "/users/me",
  notImplemented("PATCH", "/users/me", "planned in Stage 2"),
);
usersRouter.patch(
  "/users/me/business",
  notImplemented("PATCH", "/users/me/business", "planned in Stage 2"),
);

// Admin user management (FR-072, FR-014)
usersRouter.get(
  "/admin/users",
  notImplemented("GET", "/admin/users", "planned in Stage 2"),
);
usersRouter.patch(
  "/admin/users/:id/role",
  notImplemented("PATCH", "/admin/users/:id/role", "planned in Stage 2"),
);

// Admin manager management (FR-071, OPEN-10)
usersRouter.get(
  "/admin/managers",
  notImplemented("GET", "/admin/managers", "planned in Stage 2"),
);
usersRouter.post(
  "/admin/managers",
  notImplemented("POST", "/admin/managers", "planned in Stage 2"),
);
usersRouter.patch(
  "/admin/managers/:id/status",
  notImplemented("PATCH", "/admin/managers/:id/status", "planned in Stage 2"),
);
