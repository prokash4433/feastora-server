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
  // The queue is shared by every manager, so no managerId is applied here:
  // access is enforced by the `booking:read:managed` gate on the route.
  if (query.page === undefined && query.limit === undefined) {
    const items = await findManagerBookingsFiltered(query);
    sendSuccess(res, items, "OK");
    return;
  }
  const result = await findManagerBookingsPaginated({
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

  // Detail is open to admins, to every manager (the shared queue) and to the
  // customer who submitted it — nobody else.
  const mayView =
    req.user.role === "admin" ||
    req.user.role === "manager" ||
    ownsResource(req.user.id, booking.customerId);
  if (!mayView) {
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

  // Shared queue: the route already enforced the manager-only
  // `booking:respond` capability, so any signed-in manager may accept or
  // reject any request — no per-manager ownership filter is applied (that
  // filter is exactly what used to hide requests from every dashboard but
  // one). Consistency instead comes from the state machine below plus the
  // `expectedStatus: "Pending"` guard on the write.
  if (req.user.role !== "manager") {
    throw AppError.forbidden("Only a catering manager can decide a booking.");
  }

  if (existing.bookingStatus !== "Pending") {
    throw AppError.badRequest(
      `Cannot ${decision === "Confirmed" || decision === "accept" ? "accept" : "reject"} a booking with status "${existing.bookingStatus}".`,
      "INVALID_BOOKING_STATE",
    );
  }

  const nextStatus =
    decision === "Confirmed" || decision === "accept" ? "Confirmed" : "Rejected";
  const updated = await updateBookingDecision(id, nextStatus, reason, "Pending");
  if (!updated) {
    // The row changed between the read above and the write: either another
    // manager decided it concurrently, or it is gone. Never overwrite.
    const current = await findBookingById(id);
    if (!current) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
    throw AppError.conflict(
      `This booking was already ${current.bookingStatus === "Pending" ? "updated" : current.bookingStatus.toLowerCase()} by another manager.`,
      "BOOKING_ALREADY_DECIDED",
    );
  }

  sendSuccess(res, updated, `Booking ${nextStatus.toLowerCase()}.`);
});

export const eventStatusHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const { status } = eventStatusSchema.parse(req.body);

  const existing = await findBookingById(id);
  if (!existing) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");

  // Same shared-queue rule as the decision handler (FR-066): any manager may
  // advance the Confirmed → Preparation → In Progress → Completed workflow of
  // any booking; the transition order below and the `expectedStatus` guard on
  // the write keep every dashboard on the same state.
  if (req.user.role !== "manager") {
    throw AppError.forbidden("Only a catering manager can update an event status.");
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

  const updated = await updateBookingStatus(id, status, existing.bookingStatus);
  if (!updated) {
    const current = await findBookingById(id);
    if (!current) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
    throw AppError.conflict(
      `This booking just moved to "${current.bookingStatus}" — reload to see the latest state.`,
      "BOOKING_ALREADY_UPDATED",
    );
  }

  sendSuccess(res, updated, "Event status updated.");
});
