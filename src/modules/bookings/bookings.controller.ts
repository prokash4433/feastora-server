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
