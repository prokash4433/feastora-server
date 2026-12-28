import { z } from "zod";

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

/**
 * Checkout request — deliberately minimal.
 *
 * The client sends ONLY the booking id. Price, package, currency, guest
 * count and the total are always read from MongoDB and computed on the
 * server (FR-086), and success/cancel redirect URLs are built from
 * `CLIENT_URL` so a request body can never turn checkout into an open
 * redirect.
 */
export const checkoutSchema = z.object({
  bookingId: z.string().trim().regex(OBJECT_ID_REGEX, "Invalid booking id"),
});

/** `GET /payments/booking/:bookingId` (+ optional Stripe session to verify). */
export const bookingPaymentParamsSchema = z.object({
  bookingId: z.string().trim().regex(OBJECT_ID_REGEX, "Invalid booking id"),
});

export const bookingPaymentQuerySchema = z.object({
  /** Passed back from Stripe via `success_url` — verified server-side. */
  session_id: z
    .string()
    .trim()
    .max(128)
    .regex(/^cs_[a-zA-Z0-9_]+$/, "Invalid Stripe session id")
    .optional(),
});

/** `GET /payments/history` / `GET /payments/me` — the customer's ledger. */
export const paymentHistoryQuerySchema = z.object({
  status: z.enum(["Pending", "Paid", "Failed", "Refunded"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

/** `GET /payments/manager` — manager revenue & pending-payment view. */
export const managerPaymentsQuerySchema = z.object({
  status: z.enum(["Pending", "Paid", "Failed", "Refunded"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type BookingPaymentQuery = z.infer<typeof bookingPaymentQuerySchema>;
export type PaymentHistoryQuery = z.infer<typeof paymentHistoryQuerySchema>;
export type ManagerPaymentsQuery = z.infer<typeof managerPaymentsQuerySchema>;
