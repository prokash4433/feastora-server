import type { RequestHandler } from "express";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { AppError } from "../../utils/app-error.js";
import { ownsResource } from "../../middlewares/authorize.js";
import { createBooking, listMyBookings } from "./bookings.service.js";
import {
  bookingDecisionSchema,
  createBookingSchema,
  eventStatusSchema,
  managerBookingsQuerySchema,
} from "./bookings.validation.js";
import {
  findBookingById,
  findEnrichedBookingById,
  findManagerBookingsFiltered,
  findManagerBookingsPaginated,
  updateBookingDecision,
  updateBookingStatus,
} from "./bookings.repository.js";

const EVENT_STATUS_ORDER = ["Confirmed", "Preparation", "In Progress", "Completed"] as const;

export const createBookingHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const input = createBookingSchema.parse(req.body);
  const booking = await createBooking(req.user, input);
  sendSuccess(res, booking, "Booking request submitted successfully", 201);
});

export const myBookingsHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const bookings = await listMyBookings(req.user.id);
  sendSuccess(res, bookings, "OK");
});

export const managerBookingsHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const query = managerBookingsQuerySchema.parse(req.query);
  // Opt-in pagination: no `page`/`limit` → the full list as a plain array
  // (what the dashboard pages consume); either param → `{ items, pagination }`.
  if (query.page === undefined && query.limit === undefined) {
    const items = await findManagerBookingsFiltered(req.user.id, query);
    sendSuccess(res, items, "OK");
    return;
  }
  const result = await findManagerBookingsPaginated(req.user.id, {
    ...query,
    page: query.page ?? 1,
    limit: query.limit ?? 10,
  });
  sendSuccess(res, result, "OK");
});

export const getBookingByIdHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const booking = await findEnrichedBookingById(id);
  if (!booking) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");

  const isOwner =
    req.user.role === "admin" ||
    ownsResource(req.user.id, booking.customerId) ||
    ownsResource(req.user.id, booking.managerId);
  if (!isOwner) {
    throw AppError.forbidden("You do not have access to this booking.");
  }

  sendSuccess(res, booking, "OK");
});

export const decisionHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const { decision, reason } = bookingDecisionSchema.parse(req.body);

  const existing = await findBookingById(id);
  if (!existing) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");

  // Ownership is mandatory: the route is gated by the manager-only
  // `booking:respond` capability, and this second check guarantees no
  // manager can accept/reject a booking belonging to somebody else's
  // packages (FR-064, user-roles-and-permissions.md §4).
  if (!ownsResource(req.user.id, existing.managerId)) {
    throw AppError.forbidden("You do not own this booking.");
  }

  if (existing.bookingStatus !== "Pending") {
    throw AppError.badRequest(
      `Cannot ${decision === "Confirmed" || decision === "accept" ? "accept" : "reject"} a booking with status "${existing.bookingStatus}".`,
      "INVALID_BOOKING_STATE",
    );
  }

  const nextStatus =
    decision === "Confirmed" || decision === "accept" ? "Confirmed" : "Rejected";
  const updated = await updateBookingDecision(id, nextStatus, reason);
  if (!updated) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");

  sendSuccess(res, updated, `Booking ${nextStatus.toLowerCase()}.`);
});

export const eventStatusHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const { status } = eventStatusSchema.parse(req.body);

  const existing = await findBookingById(id);
  if (!existing) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");

  // Same ownership rule as the decision handler (FR-066): only the owning
  // manager advances the Confirmed → Preparation → In Progress → Completed
  // workflow of their own bookings.
  if (!ownsResource(req.user.id, existing.managerId)) {
    throw AppError.forbidden("You do not own this booking.");
  }

  const currentIndex = EVENT_STATUS_ORDER.indexOf(
    existing.bookingStatus as (typeof EVENT_STATUS_ORDER)[number],
  );
  const nextIndex = EVENT_STATUS_ORDER.indexOf(status);

  if (currentIndex === -1) {
    throw AppError.badRequest(
      `Event status cannot be updated from "${existing.bookingStatus}".`,
      "INVALID_EVENT_STATE",
    );
  }
  if (nextIndex <= currentIndex) {
    throw AppError.badRequest(
      `Cannot transition event status from "${existing.bookingStatus}" to "${status}".`,
      "INVALID_EVENT_TRANSITION",
    );
  }

  const updated = await updateBookingStatus(id, status);
  if (!updated) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");

  sendSuccess(res, updated, "Event status updated.");
});
