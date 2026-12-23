import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../utils/app-error.js";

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

/**
 * Create a Stripe Checkout Session via Stripe REST API using the booking's
 * server-computed totalPrice (never from client).
 */
export async function createStripeCheckoutSession(params: {
  bookingId: string;
  packageTitle: string;
  amount: number;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<StripeCheckoutSessionResult> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw AppError.internal("Stripe is not configured on the server.");
  }

  const body = new URLSearchParams({
    mode: "payment",
    "payment_method_types[0]": "card",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][product_data][name]": params.packageTitle,
    "line_items[0][price_data][unit_amount]": String(Math.round(params.amount * 100)),
    "line_items[0][quantity]": "1",
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    customer_email: params.customerEmail,
    "metadata[bookingId]": params.bookingId,
  });

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw AppError.badRequest(
      `Stripe checkout creation failed: ${errText}`,
      "STRIPE_ERROR",
    );
  }

  const json = (await response.json()) as { id: string; url: string };
  return { id: json.id, url: json.url };
}

/**
 * Verify Stripe webhook signature (HMAC-SHA256) using `STRIPE_WEBHOOK_SECRET`
 * and parse the event payload.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
): StripeWebhookEvent {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw AppError.internal("Stripe webhook secret is not configured.");
  }
  if (!signatureHeader) {
    throw AppError.badRequest("Missing Stripe-Signature header.", "MISSING_SIGNATURE");
  }

  const parts = signatureHeader.split(",").reduce<Record<string, string>>((acc, part) => {
    const [k, v] = part.split("=");
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});

  const timestamp = parts.t;
  const expectedSig = parts.v1;
  if (!timestamp || !expectedSig) {
    throw AppError.badRequest("Invalid Stripe-Signature header.", "INVALID_SIGNATURE");
  }

  const payloadString = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const signedPayload = `${timestamp}.${payloadString}`;
  const computedSig = createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");

  const sigBuffer = Buffer.from(expectedSig, "hex");
  const computedBuffer = Buffer.from(computedSig, "hex");

  if (
    sigBuffer.length !== computedBuffer.length ||
    !timingSafeEqual(sigBuffer, computedBuffer)
  ) {
    throw AppError.badRequest("Invalid Stripe webhook signature.", "INVALID_SIGNATURE");
  }

  return JSON.parse(payloadString) as StripeWebhookEvent;
}
