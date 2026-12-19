/**
 * Zod schemas for the bookings endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-040, FR-052–FR-054, FR-064–FR-066, FR-075
 * Planned in: Stages 3–4 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   createBookingSchema     eventDate, eventLocation, eventType, guestCount,
                            specialInstructions — totalAmount/status are never accepted
   decisionSchema          accept | reject (+ reason)
   eventStatusSchema       closed workflow transitions (FR-066)
   listBookingsQuerySchema status, paymentStatus, dateFrom, dateTo, managerId, name
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
