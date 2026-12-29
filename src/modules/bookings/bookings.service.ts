import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import type { SessionUser } from "../../types/index.js";
import { AppError } from "../../utils/app-error.js";
import { findById } from "../packages/packages.repository.js";
import {
  createBookingDoc,
  findActiveDuplicateBooking,
  findBookingsByCustomer,
  type BookingRecord,
} from "./bookings.repository.js";
import type { CreateBookingInput } from "./bookings.validation.js";

function generateBookingRef(): string {
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return `FST-${stamp}-${suffix}`;
}

function startOfUtcDay(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

/**
 * Create a booking request without payment processing (FR-040, FR-054).
 * Recomputes `totalAmount` strictly from the live MongoDB package document.
 *
 * `managerId` is always the owner of the selected package (never the caller's
 * guess), so the record stays attributable even though the manager queue that
 * reads it is shared by every manager. An identical live request from the same
 * customer is refused with 409 rather than stored twice.
 */
export async function createBooking(
  user: SessionUser,
  input: CreateBookingInput,
): Promise<BookingRecord> {
  const pkg = await findById(input.packageId);
  if (!pkg) {
    throw AppError.notFound("Catering package not found");
  }
  if (!pkg.isAvailable) {
    throw AppError.conflict(
      "This catering package is currently unavailable for booking.",
    );
  }
  if (input.guestCount < pkg.minGuestCount) {
    throw AppError.badRequest(
      `Minimum guest count for this package is ${pkg.minGuestCount} guests.`,
      "MIN_GUESTS_NOT_MET",
    );
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const selected = startOfUtcDay(input.eventDate);
  const today = startOfUtcDay(todayStr);
  if (Number.isNaN(selected.getTime()) || selected < today) {
    throw AppError.badRequest(
      "Please select a valid future event date.",
      "INVALID_EVENT_DATE",
    );
  }

  const duplicate = await findActiveDuplicateBooking(
    user.id,
    pkg.id,
    input.eventDate,
  );
  if (duplicate) {
    throw AppError.conflict(
      "You already have an active booking request for this package on the selected date.",
      "DUPLICATE_BOOKING",
    );
  }

  const totalAmount = pkg.pricePerPerson * input.guestCount;

  return createBookingDoc({
    bookingRef: generateBookingRef(),
    customerId: user.id,
    customerName: user.name,
    customerEmail: user.email,
    managerId: new ObjectId(pkg.managerId),
    packageId: new ObjectId(pkg.id),
    packageSnapshot: {
      name: pkg.name,
      pricePerPerson: pkg.pricePerPerson,
      currency: pkg.currency,
      ...(pkg.image ? { image: pkg.image } : {}),
      categoryName: pkg.category.name,
      minGuestCount: pkg.minGuestCount,
    },
    eventDate: input.eventDate,
    eventLocation: input.eventLocation ?? "",
    ...(input.eventType ? { eventType: input.eventType } : {}),
    guestCount: input.guestCount,
    ...(input.specialInstructions
      ? { specialInstructions: input.specialInstructions }
      : {}),
    totalAmount,
    currency: pkg.currency,
    bookingStatus: "Pending",
    paymentStatus: "Unpaid",
  });
}

export function listMyBookings(userId: string): Promise<BookingRecord[]> {
  return findBookingsByCustomer(userId);
}
