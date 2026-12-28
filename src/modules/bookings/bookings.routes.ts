import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requirePermission } from "../../middlewares/authorize.js";
import { notImplemented } from "../../utils/not-implemented.js";
import {
  createBookingHandler,
  decisionHandler,
  eventStatusHandler,
  getBookingByIdHandler,
  managerBookingsHandler,
  myBookingsHandler,
} from "./bookings.controller.js";

export const bookingsRouter: Router = Router();

// Customer (FR-040, FR-052–FR-054) — literal segments before `/bookings/:id`
bookingsRouter.post(
  "/bookings",
  requireAuth,
  requirePermission("booking:create"),
  createBookingHandler,
);
bookingsRouter.get(
  "/bookings/me",
  requireAuth,
  requirePermission("booking:read:own"),
  myBookingsHandler,
);

// Manager (FR-064–FR-066) — EXCLUSIVELY the signed-in manager's own
// bookings. Gated by capability rather than a role list: `booking:read:managed`
// is held by the `manager` role only, so an admin (who owns nothing here) and
// every customer are refused with 403 before the handler runs, and the
// repository still filters on `managerId = req.user.id` as a second layer.
bookingsRouter.get(
  "/bookings/manager",
  requireAuth,
  requirePermission("booking:read:managed"),
  managerBookingsHandler,
);

// Admin platform-wide list (FR-075) lives on /admin/bookings — admin module.
bookingsRouter.get("/bookings", notImplemented("GET", "/bookings", "planned in Stage 4"));

// Detail (owner / owning manager / admin, CH-2)
bookingsRouter.get("/bookings/:id", requireAuth, getBookingByIdHandler);
bookingsRouter.patch(
  "/bookings/:id/cancel",
  notImplemented("PATCH", "/bookings/:id/cancel", "planned in Stage 4"),
);

// Manager decision + event workflow (FR-064, FR-066). Both are gated by a
// manager-only capability and then re-checked for ownership in the handler,
// so a manager can never accept, reject or advance somebody else's booking.
bookingsRouter.patch(
  "/bookings/:id/decision",
  requireAuth,
  requirePermission("booking:respond"),
  decisionHandler,
);
bookingsRouter.patch(
  "/bookings/:id/event-status",
  requireAuth,
  requirePermission("event:update"),
  eventStatusHandler,
);
