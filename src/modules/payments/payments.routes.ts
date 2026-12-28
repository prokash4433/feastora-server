import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
import { rateLimit } from "../../middlewares/rate-limit.js";
import {
  adminTransactionsHandler,
  adminTransactionsSummaryHandler,
  bookingPaymentHandler,
  createCheckoutSessionHandler,
  managerPaymentsHandler,
  paymentHistoryHandler,
  stripeWebhookHandler,
} from "./payments.controller.js";

export const paymentsRouter: Router = Router();

/**
 * Rate limits (NFR). Mounted AFTER `requireAuth` so the counter key can
 * include the user id — one account cannot starve everyone behind the same
 * NAT, and anonymous floods are still capped per IP.
 *
 * The webhook is intentionally NOT rate-limited: it is server-to-server,
 * signature-verified, and Stripe's retries must never be dropped.
 */
const checkoutLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  keyPrefix: "payments:checkout",
});
const readLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  keyPrefix: "payments:read",
});

// ---------------------------------------------------------------------------
// Customer — Pay After Service Completion (FR-081–FR-086)
// ---------------------------------------------------------------------------

// Body: { bookingId } only. Price/total/currency come from MongoDB.
paymentsRouter.post(
  "/payments/create-checkout-session",
  requireAuth,
  checkoutLimiter,
  createCheckoutSessionHandler,
);
// Alias kept for older clients of this module (same handler, same rules).
paymentsRouter.post(
  "/payments/checkout",
  requireAuth,
  checkoutLimiter,
  createCheckoutSessionHandler,
);

// Server-verified state for one booking (also used after the Stripe return).
paymentsRouter.get(
  "/payments/booking/:bookingId",
  requireAuth,
  readLimiter,
  bookingPaymentHandler,
);

// Customer transaction history (FR-052).
paymentsRouter.get("/payments/history", requireAuth, readLimiter, paymentHistoryHandler);
paymentsRouter.get("/payments/me", requireAuth, readLimiter, paymentHistoryHandler);

// ---------------------------------------------------------------------------
// Manager — read-only revenue & awaiting-payment view (FR-068)
// Managers can never initiate or confirm a payment (FR-067: no `payment:*`).
// ---------------------------------------------------------------------------
paymentsRouter.get(
  "/payments/manager",
  requireAuth,
  requireRole("manager", "admin"),
  readLimiter,
  managerPaymentsHandler,
);

// ---------------------------------------------------------------------------
// Admin — global transaction monitoring (FR-076)
// ---------------------------------------------------------------------------
paymentsRouter.get(
  "/payments/transactions/summary",
  requireAuth,
  requireRole("admin"),
  readLimiter,
  adminTransactionsSummaryHandler,
);
paymentsRouter.get(
  "/payments/transactions",
  requireAuth,
  requireRole("admin"),
  readLimiter,
  adminTransactionsHandler,
);

// ---------------------------------------------------------------------------
// Stripe webhook — server-to-server, HMAC-verified over the raw body
// (the raw mount lives in `app.ts`, BEFORE `express.json`).
// ---------------------------------------------------------------------------
paymentsRouter.post("/payments/webhook", stripeWebhookHandler);
