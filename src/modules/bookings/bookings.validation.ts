import { z } from "zod";

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Zod schema for creating a booking request (FR-040, FR-052–FR-054).
 * Total amount and status are NEVER accepted from the client — always
 * computed and initialized server-side. Payment processing is out of scope.
 */
export const createBookingSchema = z.object({
  packageId: z.string().trim().regex(OBJECT_ID_REGEX, "Invalid package id"),
  eventDate: z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, "Event date must be in YYYY-MM-DD format"),
  guestCount: z.coerce
    .number()
    .int("Guest count must be a whole number")
    .min(1, "Guest count must be at least 1")
    .max(10000, "Guest count cannot exceed 10,000"),
  eventLocation: z
    .string()
    .trim()
    .max(200, "Event location must be 200 characters or fewer")
    .optional(),
  eventType: z
    .string()
    .trim()
    .max(100, "Event type must be 100 characters or fewer")
    .optional(),
  specialInstructions: z
    .string()
    .trim()
    .max(1000, "Special instructions must be 1,000 characters or fewer")
    .optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
