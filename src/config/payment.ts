/**
 * Payment provider configuration — **Stripe**.
 *
 * The assignment allowed "SSLCommerz or Stripe"; the project decision is
 * Stripe, recorded as `OPEN-01` in feastora-docs/requirements.md and
 * technical-decisions.md.
 *
 * Stage 5 (payments) adds `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` to
 * `config/env.ts` (both already reserved in `.env.example`) and exports the
 * Stripe client factory from here. Nothing reads secrets yet.
 */
export const PAYMENT_PROVIDER = "stripe";

export type PaymentProvider = typeof PAYMENT_PROVIDER;
