import { randomBytes } from "node:crypto";
import { env } from "../../config/env.js";
import {
  assertChargeable,
  isPayableBookingStatus,
  normalizeCurrency,
  toMinorUnits,
} from "../../config/payment.js";
import { ownsResource } from "../../middlewares/authorize.js";
import type { SessionUser } from "../../types/index.js";
import { AppError } from "../../utils/app-error.js";
import { logger } from "../../utils/logger.js";
import { findBookingById } from "../bookings/bookings.repository.js";
import {
  attachStripeSession,
  findCustomerPayments,
  findLatestAttempt,
  findPaidTransaction,
  findPaymentBySessionId,
  findPendingAttempt,
  insertPaymentAttempt,
  isDuplicateKeyError,
  lookupUserDisplayNames,
  markAttemptFailed,
  markRefundedByPaymentIntent,
  markSessionPaid,
  findManagerPaymentsAndSummary,
  type ManagerPaymentsResult,
} from "./payments.repository.js";
import {
  createStripeCheckoutSession,
  findCheckoutSessionIdByPaymentIntent,
  retrieveStripeCheckoutSession,
  verifyStripeWebhookSignature,
  type StripeCheckoutSession,
} from "./stripe.service.js";
import type {
  CheckoutInput,
  ManagerPaymentsQuery,
  PaymentHistoryQuery,
} from "./payments.validation.js";

/**
 * A Stripe Checkout Session stays valid for 24 h. Within this window the
 * same Pending attempt (and therefore the same transaction id) is reused so
 * a double-click or a browser refresh cannot spawn a second session; after
 * it the attempt is closed as Failed and a fresh one is created.
 */
const SESSION_REUSE_MS = 23 * 60 * 60 * 1000;
/** A Pending attempt with no session after this long means a crashed call. */
const STUCK_ATTEMPT_MS = 2 * 60 * 1000;

/** App-level unique transaction id (FR-083) — one per payment attempt. */
function generateTransactionId(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = randomBytes(4).toString("hex").toUpperCase();
  return `TXN-${stamp}-${suffix}`;
}

/** Absolute post-checkout URLs, built server-side from `CLIENT_URL`. */
function buildRedirectUrls(bookingId: string): { successUrl: string; cancelUrl: string } {
  const clientUrl = env.clientUrl.replace(/\/+$/, "");
  // `{CHECKOUT_SESSION_ID}` is replaced by Stripe with the real session id,
  // so the result page can ask the API to verify THAT session instead of
  // trusting the query string (never `?payment=success` alone).
  const successUrl =
    `${clientUrl}/dashboard/customer/payments/success` +
    `?session_id={CHECKOUT_SESSION_ID}&booking_id=${bookingId}`;
  const cancelUrl =
    `${clientUrl}/dashboard/customer/payments/cancel?booking_id=${bookingId}`;
  return { successUrl, cancelUrl };
}

/**
 * Start (or resume) the single Stripe transaction for an accepted booking.
 *
 * Trust boundary: the client sends ONLY `bookingId`. Price per person,
 * guest count, currency and the total are read from MongoDB here and the
 * amount charged is derived from them — a manipulated browser request can
 * change nothing (FR-086).
 *
 * Eligibility (Pay After Service Completion):
 *   booking must be owned by the caller, **`Completed`** (the manager has
 *   delivered the service), and not yet `Paid`.
 */
export async function initiateCheckout(user: SessionUser, input: CheckoutInput) {
  const booking = await findBookingById(input.bookingId);
  if (!booking) {
    throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
  }
  if (!ownsResource(user.id, booking.customerId)) {
    throw AppError.forbidden("You can only pay for your own bookings.");
  }
  if (!isPayableBookingStatus(booking.bookingStatus)) {
    throw AppError.conflict(
      "Payment unlocks once your Catering Manager marks the event Completed.",
      "BOOKING_NOT_COMPLETED",
    );
  }
  if (booking.paymentStatus === "Paid") {
    throw AppError.conflict("This booking is already paid.", "ALREADY_PAID");
  }

  // Independent duplicate-payment gate (works even if the booking field is
  // stale): a second successful transaction can never be created.
  const paidTransaction = await findPaidTransaction(booking.id);
  if (paidTransaction) {
    throw AppError.conflict("This booking is already paid.", "ALREADY_PAID");
  }

  // ---- Amount: server-side only -----------------------------------------
  // `packageSnapshot.pricePerPerson × guestCount` is what the booking was
  // created with (createBooking computes it from the live package document).
  const snapshotPrice = booking.packageSnapshot?.pricePerPerson;
  const recomputed =
    typeof snapshotPrice === "number" && snapshotPrice > 0
      ? snapshotPrice * booking.guestCount
      : null;
  if (recomputed !== null && recomputed !== booking.totalAmount) {
    // Never silently charge a different number than the booked one: the
    // booking total is the agreed price, so it wins and the drift is logged.
    logger.warn(
      `[payments] Booking ${booking.bookingRef}: snapshot total ${recomputed} != stored total ${booking.totalAmount}; charging stored total.`,
    );
  }

  const amount = booking.totalAmount;
  const currency = normalizeCurrency(booking.currency);
  const amountMinor = toMinorUnits(currency, amount);
  assertChargeable(currency, amountMinor);

  // ---- Reuse the in-flight attempt when there is one ---------------------
  const pending = await findPendingAttempt(booking.id);
  if (pending) {
    const ageMs = Date.now() - new Date(pending.createdAt).getTime();
    const samePrice =
      pending.amountMinor === amountMinor && pending.currency === currency;

    if (pending.stripeSessionId && samePrice && ageMs < SESSION_REUSE_MS) {
      return {
        bookingId: booking.id,
        transactionId: pending.transactionId,
        sessionId: pending.stripeSessionId,
        url:
          pending.stripeSessionUrl ??
          `${env.clientUrl.replace(/\/+$/, "")}/dashboard/customer/payments?payment=success&booking_id=${booking.id}`,
        amount,
        currency,
        reused: true,
      };
    }
    // Stuck (crashed before the session existed) or past its window: close
    // it so the partial unique index frees this booking for a new attempt.
    if (!pending.stripeSessionId && ageMs < STUCK_ATTEMPT_MS) {
      throw AppError.conflict(
        "A checkout for this booking is already in progress. Please try again in a moment.",
        "CHECKOUT_IN_PROGRESS",
      );
    }
    await markAttemptFailed(
      { transactionId: pending.transactionId },
      pending.stripeSessionId
        ? "Checkout session expired before payment."
        : "Checkout could not be started.",
    );
  }

  // ---- New attempt: ledger row FIRST, then the Stripe session ------------
  const transactionId = generateTransactionId();
  const displayNames = await lookupUserDisplayNames([booking.managerId]);
  const managerName = displayNames.get(booking.managerId)?.name ?? "";
  let attempt;
  try {
    attempt = await insertPaymentAttempt({
      transactionId,
      bookingId: booking.id,
      customerId: booking.customerId,
      customerName: booking.customerName,
      customerEmail: booking.customerEmail,
      managerId: booking.managerId,
      managerName,
      packageId: booking.packageId,
      packageTitle: booking.packageSnapshot?.name ?? "Catering Package",
      guestCount: booking.guestCount,
      pricePerPerson: booking.packageSnapshot?.pricePerPerson ?? 0,
      amount,
      amountMinor,
      currency,
    });
  } catch (error) {
    // Two simultaneous "Pay Now" clicks: the loser of the unique Pending
    // index reuses the winner's attempt instead of creating a second one.
    if (isDuplicateKeyError(error)) {
      const winner = await findPendingAttempt(booking.id);
      if (winner?.stripeSessionId && winner.stripeSessionUrl) {
        return {
          bookingId: booking.id,
          transactionId: winner.transactionId,
          sessionId: winner.stripeSessionId,
          url: winner.stripeSessionUrl,
          amount,
          currency,
          reused: true,
        };
      }
      throw AppError.conflict(
        "A checkout for this booking is already in progress. Please try again in a moment.",
        "CHECKOUT_IN_PROGRESS",
      );
    }
    throw error;
  }

  try {
    const { successUrl, cancelUrl } = buildRedirectUrls(booking.id);
    const session = await createStripeCheckoutSession({
      bookingId: booking.id,
      transactionId,
      packageTitle: attempt.packageTitle || "Catering Package",
      amountMinor,
      currency,
      customerEmail: booking.customerEmail || user.email,
      customerName: booking.customerName,
      // Hosted-page review details — all read from MongoDB above, never
      // from the request body, like the amount itself.
      bookingRef: booking.bookingRef,
      eventDate: booking.eventDate,
      eventLocation: booking.eventLocation,
      guestCount: booking.guestCount,
      pricePerPerson: booking.packageSnapshot?.pricePerPerson,
      packageImage: booking.packageSnapshot?.image,
      successUrl,
      cancelUrl,
    });

    await attachStripeSession(transactionId, session.id, session.url);

    return {
      bookingId: booking.id,
      transactionId,
      sessionId: session.id,
      url: session.url,
      amount,
      currency,
      reused: false,
    };
  } catch (error) {
    // The attempt must not stay Pending forever: a failed session creation
    // would otherwise block the booking (and inflate "pending" totals).
    await markAttemptFailed(
      { transactionId },
      "Stripe checkout could not be created.",
    ).catch(() => undefined);
    throw error;
  }
}

/** Why the Pay button is (or is not) available for this booking. */
type PaymentBlockedReason =
  | "BOOKING_NOT_FOUND"
  | "BOOKING_NOT_COMPLETED"
  | "BOOKING_NOT_ACTIVE"
  | "ALREADY_PAID"
  | null;

/**
 * Server-verified payment state for ONE booking — the endpoint the payments
 * page calls after returning from Stripe. `payment.status` comes from
 * MongoDB (updated only by the signed webhook), never from the redirect URL.
 */
export async function getBookingPaymentState(
  user: SessionUser,
  bookingId: string,
  sessionId?: string,
) {
  const booking = await findBookingById(bookingId);
  if (!booking) {
    throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
  }
  if (!ownsResource(user.id, booking.customerId)) {
    throw AppError.forbidden("You do not have access to this booking.");
  }

  // The `session_id` echoed back by Stripe must belong to THIS booking —
  // otherwise a crafted link could point at somebody else's payment.
  if (sessionId) {
    const sessionPayment = await findPaymentBySessionId(sessionId);
    if (!sessionPayment || sessionPayment.bookingId !== booking.id) {
      throw AppError.badRequest(
        "This checkout session does not belong to the booking.",
        "SESSION_BOOKING_MISMATCH",
      );
    }
  }

  // The signed webhook is the PRIMARY path that records a payment — but not
  // the only trusted one. While an attempt is still Pending, re-read the
  // Checkout Session from Stripe (server-to-server, secret key) and run it
  // through the same idempotent, amount-checked finalisation the webhook
  // uses. This is what lets the customer's return from Checkout confirm a
  // payment when webhook delivery is delayed or never happens (a localhost
  // server has no public URL Stripe can call). The verdict still comes from
  // Stripe's API plus our stored amount — never from the redirect URL.
  const latestAttempt = await findLatestAttempt(booking.id);
  if (latestAttempt?.status === "Pending" && latestAttempt.stripeSessionId) {
    try {
      await finalizeCheckoutSession(latestAttempt.stripeSessionId);
    } catch (error) {
      // Stripe unreachable etc.: answer from MongoDB rather than fail the read;
      // the next poll (or the webhook) gets another chance.
      logger.warn(
        `[payments] Could not reconcile session ${latestAttempt.stripeSessionId} for booking ${booking.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    // The booking snapshot above predates the reconciliation — pick up the
    // flip it may just have caused so the response is self-consistent.
    const refreshed = await findBookingById(booking.id);
    if (refreshed) booking.paymentStatus = refreshed.paymentStatus;
  }

  const paidTransaction = await findPaidTransaction(booking.id);

  let reason: PaymentBlockedReason = null;
  if (booking.paymentStatus === "Paid" || paidTransaction) {
    reason = "ALREADY_PAID";
  } else if (isPayableBookingStatus(booking.bookingStatus)) {
    // `Completed` — the manager delivered the service, so the invoice is due.
    reason = null;
  } else if (
    booking.bookingStatus === "Rejected" ||
    booking.bookingStatus === "Cancelled"
  ) {
    reason = "BOOKING_NOT_ACTIVE";
  } else {
    // Pending / Confirmed / Preparation / In Progress — service not
    // delivered yet, so nothing may be charged (Pay After Service Completion).
    reason = "BOOKING_NOT_COMPLETED";
  }

  const canPay = reason === null;

  return {
    booking: {
      id: booking.id,
      bookingRef: booking.bookingRef,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
      eventDate: booking.eventDate,
      guestCount: booking.guestCount,
      packageId: booking.packageId,
      packageTitle: booking.packageSnapshot?.name ?? "",
      pricePerPerson: booking.packageSnapshot?.pricePerPerson ?? 0,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
      createdAt: booking.createdAt,
    },
    canPay,
    reason,
    /** The successful transaction if there is one, otherwise the latest attempt. */
    payment: paidTransaction ?? latestAttempt ?? null,
  };
}

/** `GET /payments/history` — the caller's own transactions, newest first. */
export function getPaymentHistory(user: SessionUser, query: PaymentHistoryQuery) {
  return findCustomerPayments(user.id, query);
}

/** Manager revenue/pending view (FR-068) — scoped to the caller's bookings. */
export function getManagerPayments(
  managerId: string,
  query: ManagerPaymentsQuery,
): Promise<ManagerPaymentsResult> {
  return findManagerPaymentsAndSummary(managerId, query);
}

/** Narrow a Stripe Checkout Session payload to what finalisation needs. */
function sessionObjectFromEvent(object: Record<string, unknown>): {
  sessionId?: string;
  paymentIntent?: string;
} {
  const sessionId = typeof object.id === "string" ? object.id : undefined;
  const paymentIntent =
    typeof object.payment_intent === "string" ? object.payment_intent : undefined;
  return { sessionId, paymentIntent };
}

/**
 * Re-read the session from Stripe, verify it really was paid, then record it
 * (idempotently). The webhook payload itself is trusted only for *what to
 * look up* — the verdict always comes from Stripe's API + our stored amount.
 */
async function finalizeCheckoutSession(sessionId: string): Promise<void> {
  const existing = await findPaymentBySessionId(sessionId);
  if (!existing) {
    logger.error(`[payments] Webhook for unknown checkout session ${sessionId}`);
    return;
  }
  // Duplicate/out-of-order delivery: never downgrade an existing status.
  if (existing.status === "Paid" || existing.status === "Refunded") return;

  const session: StripeCheckoutSession = await retrieveStripeCheckoutSession(sessionId);

  if (
    session.status !== "complete" ||
    (session.payment_status !== "paid" &&
      session.payment_status !== "no_payment_required")
  ) {
    logger.warn(
      `[payments] Session ${sessionId} not payable (status=${session.status}, payment_status=${session.payment_status}) — left Pending.`,
    );
    return;
  }

  const paymentIntent =
    typeof session.payment_intent === "string" ? session.payment_intent : undefined;

  const result = await markSessionPaid({
    stripeSessionId: sessionId,
    ...(paymentIntent ? { stripePaymentIntentId: paymentIntent } : {}),
    stripeAmountMinor:
      typeof session.amount_total === "number" ? session.amount_total : null,
    stripeCurrency: session.currency ?? null,
  });

  if (result.outcome === "amount_mismatch") {
    // Amount/currency from Stripe disagrees with what we stored: refuse to
    // mark Paid and shout — this is the price-manipulation tripwire.
    logger.error(
      `[payments] AMOUNT MISMATCH for session ${sessionId}: stripe=${session.amount_total} ${session.currency}, stored=${existing.amountMinor} ${existing.currency}. Not marking Paid.`,
    );
    return;
  }
  if (result.outcome === "not_found") {
    logger.error(`[payments] Payment record disappeared for session ${sessionId}`);
    return;
  }
  if (result.outcome === "paid") {
    logger.info(
      `[payments] Payment recorded: ${result.payment?.transactionId} booking=${result.payment?.bookingId} ${existing.amount} ${existing.currency}`,
    );
  }
}

/**
 * `POST /payments/webhook` — signature-verified, idempotent event intake.
 *
 * Returns after doing its work; any thrown AppError (invalid signature 400,
 * Stripe unreachable 5xx) is rendered by the global error handler, and
 * Stripe retries the delivery — which is exactly what we want for the
 * transient cases and never for the rejected ones.
 */
export async function handleStripeWebhook(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
): Promise<{ received: true; type: string }> {
  const event = verifyStripeWebhookSignature(rawBody, signatureHeader);

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const { sessionId } = sessionObjectFromEvent(event.data.object);
      if (sessionId) await finalizeCheckoutSession(sessionId);
      break;
    }

    case "checkout.session.async_payment_failed": {
      const { sessionId } = sessionObjectFromEvent(event.data.object);
      if (sessionId) {
        await markAttemptFailed({ stripeSessionId: sessionId }, "Card payment failed.");
      }
      break;
    }

    case "checkout.session.expired": {
      const { sessionId } = sessionObjectFromEvent(event.data.object);
      if (sessionId) {
        await markAttemptFailed(
          { stripeSessionId: sessionId },
          "Checkout session expired before payment.",
        );
      }
      break;
    }

    case "payment_intent.payment_failed": {
      const intent = event.data.object;
      const paymentIntentId = typeof intent.id === "string" ? intent.id : undefined;
      if (paymentIntentId) {
        // Stripe reports the decline on `last_payment_error` (not `last_error`).
        const lastError =
          intent.last_payment_error && typeof intent.last_payment_error === "object"
            ? (intent.last_payment_error as { message?: unknown }).message
            : undefined;
        const reason =
          typeof lastError === "string" && lastError
            ? lastError.slice(0, 300)
            : "Payment failed.";

        // Primary key: the intent id is stored once a session has been
        // finalised. It is NOT stored for a first-attempt decline, so fall
        // back to the owning Checkout Session (metadata never reaches the PI).
        const marked = await markAttemptFailed(
          { stripePaymentIntentId: paymentIntentId },
          reason,
        );
        if (!marked) {
          const sessionId = await findCheckoutSessionIdByPaymentIntent(paymentIntentId);
          const retried = sessionId
            ? await markAttemptFailed({ stripeSessionId: sessionId }, reason)
            : false;
          if (!retried) {
            logger.warn(
              `[payments] payment_intent.payment_failed matched no Pending attempt (intent=${paymentIntentId} session=${sessionId ?? "none"})`,
            );
          }
        }
      }
      break;
    }

    case "charge.refunded": {
      const charge = event.data.object;
      const paymentIntentId =
        typeof charge.payment_intent === "string" ? charge.payment_intent : undefined;
      if (paymentIntentId) {
        const result = await markRefundedByPaymentIntent(paymentIntentId);
        if (result.outcome === "paid") {
          logger.info(`[payments] Refund recorded for ${paymentIntentId}`);
        }
      }
      break;
    }

    default:
      // Acknowledged and ignored: unknown/irrelevant events must still 200
      // so Stripe stops retrying them.
      break;
  }

  return { received: true, type: event.type };
}
