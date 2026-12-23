import type { RequestHandler } from "express";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { AppError } from "../../utils/app-error.js";
import { createBooking, listMyBookings } from "./bookings.service.js";
import { createBookingSchema } from "./bookings.validation.js";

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

import {
  findBookingById,
  findManagerBookings,
  updateBookingStatus,
} from "./bookings.repository.js";

export const managerBookingsHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const bookings = await findManagerBookings(req.user.id);
  sendSuccess(res, bookings, "OK");
});

export const getBookingByIdHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const booking = await findBookingById(id);
  if (!booking) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
  sendSuccess(res, booking, "OK");
});

export const decisionHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const body = (req.body ?? {}) as { decision?: string };
  const nextStatus =
    body.decision === "Confirmed" || body.decision === "accept"
      ? "Confirmed"
      : body.decision === "Rejected" || body.decision === "reject"
        ? "Rejected"
        : null;
  if (!nextStatus) {
    throw AppError.badRequest("Decision must be Confirmed or Rejected.");
  }
  const updated = await updateBookingStatus(id, nextStatus);
  if (!updated) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
  sendSuccess(res, updated, `Booking ${nextStatus.toLowerCase()}.`);
});

export const eventStatusHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const id = typeof req.params.id === "string" ? req.params.id : "";
  const body = (req.body ?? {}) as { status?: string };
  const allowed = ["Confirmed", "Preparation", "In Progress", "Completed"];
  if (!body.status || !allowed.includes(body.status)) {
    throw AppError.badRequest("Invalid event status.");
  }
  const updated = await updateBookingStatus(id, body.status);
  if (!updated) throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
  sendSuccess(res, updated, "Event status updated.");
});
