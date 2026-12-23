import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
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
bookingsRouter.post("/bookings", requireAuth, createBookingHandler);
bookingsRouter.get("/bookings/me", requireAuth, myBookingsHandler);

// Manager (FR-064–FR-066)
bookingsRouter.get(
  "/bookings/manager",
  requireAuth,
  requireRole("manager", "admin"),
  managerBookingsHandler,
);

// Admin list (FR-075)
bookingsRouter.get("/bookings", notImplemented("GET", "/bookings", "planned in Stage 4"));

// Detail + actions (owner / owning manager / admin, CH-2)
bookingsRouter.get("/bookings/:id", requireAuth, getBookingByIdHandler);
bookingsRouter.patch(
  "/bookings/:id/cancel",
  notImplemented("PATCH", "/bookings/:id/cancel", "planned in Stage 4"),
);
bookingsRouter.patch(
  "/bookings/:id/decision",
  requireAuth,
  requireRole("manager", "admin"),
  decisionHandler,
);
bookingsRouter.patch(
  "/bookings/:id/event-status",
  requireAuth,
  requireRole("manager", "admin"),
  eventStatusHandler,
);
