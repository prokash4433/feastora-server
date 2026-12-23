import { AppError } from "../../utils/app-error.js";
import { ownsResource } from "../../middlewares/authorize.js";
import { findBookingById } from "../bookings/bookings.repository.js";
import {
  createPendingPaymentDoc,
  findManagerPaymentsAndSummary,
  fulfillStripePayment,
} from "./payments.repository.js";
import {
  createStripeCheckoutSession,
  verifyStripeWebhookSignature,
} from "./stripe.service.js";
import type { CheckoutInput, ManagerPaymentsQuery } from "./payments.validation.js";

export async function initiateCheckout(
  customerId: string,
  customerEmail: string,
  input: CheckoutInput,
) {
  const booking = await findBookingById(input.bookingId);
  if (!booking) {
    throw AppError.notFound("Booking not found.", "BOOKING_NOT_FOUND");
  }
  if (!ownsResource(customerId, booking.customerId)) {
    throw AppError.forbidden("You do not own this booking.");
  }
  if ((booking.bookingStatus as string) !== "Confirmed") {
    throw AppError.badRequest(
      "Only confirmed bookings can be paid for.",
      "BOOKING_NOT_CONFIRMED",
    );
  }
  if ((booking.paymentStatus as string) === "Paid") {
    throw AppError.conflict("This booking is already paid.", "ALREADY_PAID");
  }

  const clientUrl = process.env.CLIENT_URL || "http://localhost:3000";
  const packageTitle = booking.packageSnapshot?.name ?? "Catering Package";
  const session = await createStripeCheckoutSession({
    bookingId: booking.id,
    packageTitle,
    amount: booking.totalAmount, // Always from DB, never from client
    customerEmail: booking.customerEmail || customerEmail,
    successUrl: input.successUrl ?? `${clientUrl}/dashboard/bookings?payment=success`,
    cancelUrl: input.cancelUrl ?? `${clientUrl}/dashboard/bookings?payment=cancelled`,
  });

  await createPendingPaymentDoc({
    bookingId: booking.id,
    customerId,
    managerId: booking.managerId,
    packageTitle,
    amount: booking.totalAmount,
    stripeSessionId: session.id,
  });

  return { sessionId: session.id, url: session.url };
}

export async function handleStripeWebhook(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
) {
  const event = verifyStripeWebhookSignature(rawBody, signatureHeader);

  if (event.type === "checkout.session.completed") {
    const obj = event.data.object;
    const stripeSessionId = typeof obj.id === "string" ? obj.id : undefined;
    const stripePaymentIntentId =
      typeof obj.payment_intent === "string" ? obj.payment_intent : undefined;
    const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
    const bookingId =
      typeof metadata.bookingId === "string" ? metadata.bookingId : undefined;

    await fulfillStripePayment({
      stripeSessionId,
      stripePaymentIntentId,
      bookingId,
    });
  }

  return { received: true, type: event.type };
}

export async function getManagerPayments(
  managerId: string,
  query: ManagerPaymentsQuery,
) {
  return findManagerPaymentsAndSummary(managerId, query);
}
