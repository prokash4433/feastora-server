import Stripe from "stripe";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import { logger } from "../../utils/logger.js";

export interface StripeCheckoutSessionResult {
  id: string;
  url: string;
}

export interface StripeWebhookEvent {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

/** The subset of a Checkout Session the webhook/controller logic needs. */
export interface StripeCheckoutSession {
  id: string;
  status: string | null;
  /** `paid` | `unpaid` | `no_payment_required` — Stripe's own verdict. */
  payment_status: string;
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | string[] | null;
  metadata: Record<string, string>;
}

/** Replay window for signed webhook payloads (Stripe's own default). */
const WEBHOOK_TOLERANCE_SECONDS = 300;

let client: Stripe | null = null;
let clientKey: string | null = null;

/**
 * The official Stripe Node SDK client (docs.stripe.com/checkout/quickstart).
 * Lazily constructed so the API boots — and unit tests import this module —
 * without Stripe credentials; every payment call still fails fast with
 * `PAYMENTS_NOT_CONFIGURED` while `STRIPE_SECRET_KEY` is unset.
 */
function getStripe(): Stripe {
  const secretKey = env.stripeSecretKey;
  if (!secretKey) {
    throw new AppError(
      503,
      "Online payment is not configured on the server. Set STRIPE_SECRET_KEY and restart the API.",
      "PAYMENTS_NOT_CONFIGURED",
    );
  }
  if (!client || clientKey !== secretKey) {
    client = new Stripe(secretKey);
    clientKey = secretKey;
  }
  return client;
}

/** Fail fast with a safe, non-leaking message when Stripe is not configured. */
function requireWebhookSecret(): string {
  const webhookSecret = env.stripeWebhookSecret;
  if (!webhookSecret) {
    throw new AppError(
      503,
      "Stripe webhook verification is not configured. Set STRIPE_WEBHOOK_SECRET and restart the API.",
      "PAYMENTS_NOT_CONFIGURED",
    );
  }
  return webhookSecret;
}

/**
 * Translate a Stripe SDK failure into the API's error envelope.
 *
 * Two classes of failure are separated deliberately:
 *   - **Configuration** problems (bad key, restricted key without the
 *     needed permission) are the operator's to fix, never the caller's, so
 *     they answer 5xx with an actionable, secret-free message instead of a
 *     misleading 400.
 *   - **Request** problems keep Stripe's own message (the SDK never echoes
 *     credentials in it); network failures and 5xx answers are re-labelled
 *     so a provider outage never leaks internals to the client.
 */
function mapStripeError(error: unknown): never {
  const {
    StripeError,
    StripeConnectionError,
    StripeRateLimitError,
    StripeAuthenticationError,
    StripePermissionError,
  } = Stripe.errors;

  // `rk_test_…` restricted keys (or a revoked/typo'd `sk_test_…`) reach this
  // branch: Stripe answers 401/403 because the key cannot create Checkout
  // Sessions. Surface it as a server misconfiguration, not a client error.
  if (error instanceof StripeAuthenticationError) {
    logger.error(
      `[stripe] Authentication failed — STRIPE_SECRET_KEY is missing, malformed or revoked: ${error.message}`,
    );
    throw new AppError(
      500,
      "Payment is not configured correctly on the server (Stripe rejected the API key).",
      "STRIPE_NOT_CONFIGURED",
    );
  }
  if (error instanceof StripePermissionError) {
    logger.error(
      `[stripe] Permission denied — the key lacks Stripe Checkout permission: ${error.message}. ` +
        "Replace STRIPE_SECRET_KEY with a Standard secret key (sk_test_… / sk_live_…), not a restricted one (rk_test_…).",
    );
    throw new AppError(
      500,
      "Payment is not configured correctly on the server (the Stripe API key lacks permission to create checkout sessions).",
      "STRIPE_PERMISSION_DENIED",
    );
  }

  if (error instanceof StripeConnectionError) {
    throw new AppError(
      502,
      "Payment provider is temporarily unreachable. Please try again.",
      "STRIPE_UNAVAILABLE",
    );
  }
  if (error instanceof StripeRateLimitError) {
    throw new AppError(
      429,
      "Payment provider rate limit hit. Please retry shortly.",
      "RATE_LIMITED",
    );
  }
  if (error instanceof StripeError) {
    if ((error.statusCode ?? 500) >= 500) {
      throw new AppError(
        502,
        "Payment provider is unavailable. Please try again.",
        "STRIPE_UNAVAILABLE",
      );
    }
    // The SDK's own message is safe to surface (Stripe never echoes
    // credentials in it); the raw response body is not forwarded.
    logger.warn(`[stripe] Request rejected (${error.statusCode ?? 400}): ${error.message}`);
    throw new AppError(400, error.message, "STRIPE_ERROR");
  }
  // Unknown/non-Stripe failure: never leak the underlying object.
  throw new AppError(
    502,
    "Payment provider is temporarily unreachable. Please try again.",
    "STRIPE_UNAVAILABLE",
  );
}

/** Money formatter for the hosted-page line description (never for amounts). */
function formatMoney(amount: number, currency: string): string {
  const code = currency.toUpperCase();
  const symbol = code === "BDT" ? "৳" : code === "USD" ? "$" : `${code} `;
  return `${symbol}${amount.toLocaleString("en-US")}`;
}

/**
 * The sentence Stripe renders under the total on the hosted Checkout page
 * ("1 x …"): booking reference, event date, guest count, per-person price
 * and venue — everything the customer needs to recognise their order.
 * Plain text only; capped at Stripe's 500-char product description limit.
 * Exported for unit tests (payments.test.ts).
 */
export function buildLineDescription(params: {
  bookingRef?: string;
  eventDate?: string;
  eventLocation?: string;
  guestCount?: number;
  pricePerPerson?: number;
  currency: string;
}): string {
  const parts: string[] = [];
  if (params.bookingRef) parts.push(`Booking ${params.bookingRef}`);
  if (params.eventDate) parts.push(`Event ${params.eventDate}`);
  if (typeof params.guestCount === "number" && params.guestCount > 0) {
    parts.push(
      `${params.guestCount.toLocaleString("en-US")} guests`,
    );
  }
  if (typeof params.pricePerPerson === "number" && params.pricePerPerson > 0) {
    parts.push(`${formatMoney(params.pricePerPerson, params.currency)} per person`);
  }
  if (params.eventLocation) parts.push(params.eventLocation);
  return parts.join(" · ").slice(0, 500);
}

/**
 * Create a Stripe Checkout Session for ONE booking (official hosted page —
 * no card data ever touches this server or MongoDB).
 *
 * - Amount arrives as **integer minor units** already computed by the
 *   service from MongoDB values — never from a request body.
 * - `idempotencyKey` is derived from the transaction id, so a retried
 *   network call can never create a second session (or a second charge)
 *   for one attempt.
 * - The hosted page shows the package name, the server-computed total and
 *   a "1 x …" line with the booking facts (ref, date, guests, price,
 *   venue) so the customer can review exactly what they are paying for.
 */
export async function createStripeCheckoutSession(params: {
  bookingId: string;
  transactionId: string;
  packageTitle: string;
  amountMinor: number;
  currency: string;
  customerEmail: string;
  customerName?: string;
  /** Booking facts displayed on Stripe's hosted page (server-derived). */
  bookingRef?: string;
  eventDate?: string;
  eventLocation?: string;
  guestCount?: number;
  pricePerPerson?: number;
  packageImage?: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<StripeCheckoutSessionResult> {
  try {
    const description = buildLineDescription(params);
    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: params.currency.toLowerCase(),
              unit_amount: params.amountMinor,
              product_data: {
                name: params.packageTitle.slice(0, 120),
                ...(description ? { description } : {}),
                ...(params.packageImage?.startsWith("https://")
                  ? { images: [params.packageImage].slice(0, 1) }
                  : {}),
              },
            },
          },
        ],
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        metadata: {
          bookingId: params.bookingId,
          transactionId: params.transactionId,
          ...(params.bookingRef ? { bookingRef: params.bookingRef } : {}),
          ...(params.eventDate ? { eventDate: params.eventDate } : {}),
          ...(typeof params.guestCount === "number"
            ? { guestCount: String(params.guestCount) }
            : {}),
        },
        client_reference_id: params.transactionId,
        ...(params.customerEmail ? { customer_email: params.customerEmail } : {}),
      },
      {
        // One idempotency key per payment attempt: replaying the same
        // request returns the same session instead of creating a new one.
        idempotencyKey: `feastora-checkout-${params.transactionId}`,
      },
    );

    if (!session?.id || !session.url) {
      throw new AppError(
        502,
        "Could not start checkout. Please try again.",
        "STRIPE_UNAVAILABLE",
      );
    }
    return { id: session.id, url: session.url };
  } catch (error) {
    if (error instanceof AppError) throw error;
    mapStripeError(error);
  }
}

/**
 * Server-side verification of a Checkout Session (FR-084).
 *
 * The browser redirect (`success_url`) is NEVER trusted: before a payment is
 * recorded as Paid the webhook (and this helper) re-reads the session from
 * Stripe's API and checks `payment_status`.
 */
export async function retrieveStripeCheckoutSession(
  sessionId: string,
): Promise<StripeCheckoutSession> {
  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    return {
      id: session.id,
      status: session.status,
      payment_status: session.payment_status,
      amount_total: session.amount_total,
      currency: session.currency,
      payment_intent:
        typeof session.payment_intent === "string" ? session.payment_intent : null,
      metadata: (session.metadata ?? {}) as Record<string, string>,
    };
  } catch (error) {
    mapStripeError(error);
  }
}

/**
 * Resolve the Checkout Session that owns a PaymentIntent.
 *
 * Checkout does NOT copy session metadata onto the PaymentIntent it creates,
 * so a `payment_intent.payment_failed` event carries no booking/transaction
 * reference of its own. Stripe's list endpoint is the supported way to walk
 * back from the intent to the session our ledger is keyed on.
 *
 * Returns `null` when no session owns the intent (never happens for Checkout
 * flows, but a non-Stripe PI must not crash the webhook).
 */
export async function findCheckoutSessionIdByPaymentIntent(
  paymentIntentId: string,
): Promise<string | null> {
  try {
    const sessions = await getStripe().checkout.sessions.list({
      payment_intent: paymentIntentId,
      limit: 1,
    });
    return sessions.data[0]?.id ?? null;
  } catch (error) {
    // Transient Stripe/network failures propagate (the webhook answers 5xx
    // and Stripe retries); a genuine "no session" answer is not an error.
    if (error instanceof Stripe.errors.StripeInvalidRequestError) return null;
    mapStripeError(error);
  }
}

/**
 * Verify a `Stripe-Signature` header against the raw request body using
 * `STRIPE_WEBHOOK_SECRET` (HMAC-SHA256 over `<timestamp>.<payload>`).
 *
 * The header/timestamp pre-checks preserve this API's specific error codes;
 * the cryptographic verification itself is the official SDK's
 * `stripe.webhooks.constructEvent`.
 *
 * Fails closed: missing secret, missing/malformed header, stale timestamp
 * (> 5 min, replay protection) or any signature mismatch throws 400 — the
 * global error handler then renders it in the standard envelope and the
 * event is never processed.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
): StripeWebhookEvent {
  const webhookSecret = requireWebhookSecret();
  if (!signatureHeader) {
    throw AppError.badRequest("Missing Stripe-Signature header.", "MISSING_SIGNATURE");
  }

  const timestamp = signatureHeader
    .split(",")
    .map((part) => part.trim())
    .find((part) => part.startsWith("t="))
    ?.slice(2);
  const timestampSeconds = Number(timestamp);
  if (!timestamp || !Number.isFinite(timestampSeconds)) {
    throw AppError.badRequest("Invalid Stripe-Signature header.", "INVALID_SIGNATURE");
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds);
  if (ageSeconds > WEBHOOK_TOLERANCE_SECONDS) {
    throw AppError.badRequest(
      "Stripe webhook timestamp outside the allowed tolerance.",
      "STALE_WEBHOOK",
    );
  }

  let event: StripeWebhookEvent;
  try {
    event = getStripe().webhooks.constructEvent(
      rawBody,
      signatureHeader,
      webhookSecret,
      WEBHOOK_TOLERANCE_SECONDS,
    ) as unknown as StripeWebhookEvent;
  } catch (error) {
    if (error instanceof AppError) throw error;
    // Signature mismatch / malformed header: same verdict for both.
    throw AppError.badRequest("Invalid Stripe webhook signature.", "INVALID_SIGNATURE");
  }

  if (typeof event?.type !== "string" || typeof event?.id !== "string") {
    throw AppError.badRequest(
      "Malformed Stripe webhook payload.",
      "INVALID_WEBHOOK_PAYLOAD",
    );
  }
  return event;
}
