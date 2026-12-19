import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * Booking endpoints — feastora-docs/api-documentation.md §3.4.
 * Mounted at `/api/v1` (see app.ts).
 *
 * Replace each 501 stub with routes → controller → service → repository when
 * Stages 3–4 land (FR-040, FR-052–FR-054, FR-064–FR-066, FR-075). The total
 * amount is always computed server-side (FR-054) and every query is scoped to
 * the caller (CH-2).
 */
export const bookingsRouter: Router = Router();

// Customer (FR-040, FR-052–FR-054) — literal segments before `/bookings/:id`
bookingsRouter.post(
  "/bookings",
  notImplemented("POST", "/bookings", "planned in Stage 3"),
);
bookingsRouter.get(
  "/bookings/me",
  notImplemented("GET", "/bookings/me", "planned in Stage 3"),
);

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
