/**
 * Stripe integration — payment provider decision `OPEN-01`
 * (assignment allowed SSLCommerz or Stripe; this project uses Stripe).
 *
 * Requirements: FR-081–FR-086
 * Planned in: Stages 3–5 (see feastora-docs/development-roadmap.md).
 *
 * Planned functions:
 *   createCheckoutSession(booking)  builds the session from the DB amount (FR-086)
 *   verifyWebhookSignature(rawBody) raw-body check before trusting an event (FR-084)
 *   fulfilPayment(sessionId)        idempotent Paid/Failed transition (FR-083)
 *
 * Keys: STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET (reserved in .env.example,
 * validated in config/env.ts); provider constant in config/payment.ts.
 * Skeleton only.
 */
export {};
