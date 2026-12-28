import type { RequestHandler } from "express";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import * as adminService from "../admin/admin.service.js";
import { transactionsQuerySchema } from "../admin/admin.validation.js";
import {
  bookingPaymentParamsSchema,
  bookingPaymentQuerySchema,
  checkoutSchema,
  managerPaymentsQuerySchema,
  paymentHistoryQuerySchema,
} from "./payments.validation.js";
import {
  getBookingPaymentState,
  getManagerPayments,
  getPaymentHistory,
  handleStripeWebhook,
  initiateCheckout,
} from "./payments.service.js";

/**
 * `POST /payments/create-checkout-session` (alias: `/payments/checkout`).
 * Body carries ONLY `bookingId` — every amount is computed server-side.
 */
export const createCheckoutSessionHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const input = checkoutSchema.parse(req.body);
    const result = await initiateCheckout(req.user, input);
    sendSuccess(
      res,
      result,
      result.reused ? "Checkout session resumed." : "Checkout session created.",
      201,
    );
  },
);

/** `GET /payments/booking/:bookingId` — server-verified payment state. */
export const bookingPaymentHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const params = bookingPaymentParamsSchema.parse(req.params);
  const query = bookingPaymentQuerySchema.parse(req.query);
  const result = await getBookingPaymentState(
    req.user,
    params.bookingId,
    query.session_id,
  );
  sendSuccess(res, result, "OK");
});

/** `GET /payments/history` (alias: `/payments/me`) — customer ledger. */
export const paymentHistoryHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const query = paymentHistoryQuerySchema.parse(req.query);
  const result = await getPaymentHistory(req.user, query);
  sendSuccess(res, result, "OK");
});

/** `GET /payments/manager` — manager revenue & awaiting-payment view. */
export const managerPaymentsHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const query = managerPaymentsQuerySchema.parse(req.query);
  const result = await getManagerPayments(req.user.id, query);
  sendSuccess(res, result, "OK");
});

/**
 * `POST /payments/webhook` — Stripe → server. No session: authenticity comes
 * from the HMAC signature over the RAW body (mounted with `express.raw`
 * before `express.json` in `app.ts`).
 */
export const stripeWebhookHandler: RequestHandler = asyncHandler(async (req, res) => {
  const signature = req.headers["stripe-signature"];
  const sigHeader = typeof signature === "string" ? signature : undefined;
  if (!Buffer.isBuffer(req.body)) {
    // The raw-body mount is per-route; if it ever stops applying we must
    // fail closed instead of signing a re-serialised body (which would
    // never match Stripe's signature).
    throw AppError.badRequest(
      "Webhook body must be received as raw bytes.",
      "RAW_BODY_REQUIRED",
    );
  }

  const result = await handleStripeWebhook(req.body, sigHeader);
  sendSuccess(res, result, "Webhook processed.");
});

/**
 * `GET /payments/transactions` (admin only) — global transaction monitoring.
 * Delegates to the admin module's repository so the platform-wide list and
 * the `/admin/transactions` view share ONE implementation.
 */
export const adminTransactionsHandler: RequestHandler = asyncHandler(async (req, res) => {
  const query = transactionsQuerySchema.parse(req.query);
  const data = await adminService.listTransactions(query);
  sendSuccess(res, data, "Transactions list");
});

/** `GET /payments/transactions/summary` (admin only) — status totals. */
export const adminTransactionsSummaryHandler: RequestHandler = asyncHandler(
  async (_req, res) => {
    const data = await adminService.getTransactionsSummary();
    sendSuccess(res, data, "Transactions summary");
  },
);
