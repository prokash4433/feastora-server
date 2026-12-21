import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { notImplemented } from "../../utils/not-implemented.js";
import { createBookingHandler, myBookingsHandler } from "./bookings.controller.js";

export const bookingsRouter: Router = Router();

// Customer (FR-040, FR-052–FR-054) — literal segments before `/bookings/:id`
bookingsRouter.post("/bookings", requireAuth, createBookingHandler);
bookingsRouter.get("/bookings/me", requireAuth, myBookingsHandler);

// Manager (FR-064–FR-066)
bookingsRouter.get(
  "/bookings/manager",
  notImplemented("GET", "/bookings/manager", "planned in Stage 4"),
);

// Admin list (FR-075)
bookingsRouter.get("/bookings", notImplemented("GET", "/bookings", "planned in Stage 4"));

// Detail + actions (owner / owning manager / admin, CH-2)
bookingsRouter.get(
  "/bookings/:id",
  notImplemented("GET", "/bookings/:id", "planned in Stage 4"),
);
bookingsRouter.patch(
  "/bookings/:id/cancel",
  notImplemented("PATCH", "/bookings/:id/cancel", "planned in Stage 4"),
);
bookingsRouter.patch(
  "/bookings/:id/decision",
  notImplemented("PATCH", "/bookings/:id/decision", "planned in Stage 4"),
);
bookingsRouter.patch(
  "/bookings/:id/event-status",
  notImplemented("PATCH", "/bookings/:id/event-status", "planned in Stage 4"),
);
