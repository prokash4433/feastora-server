/**
 * Prints the post-payment state of the E2E booking: booking + ledger row.
 * Run:  npx tsx scripts/payments-e2e-verify.ts
 */
import { ObjectId } from "mongodb";
import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";

await connectToMongoDB();
try {
  const state = await db.collection("e2e_state").findOne({ name: "checkout" });
  if (!state) {
    console.log("no e2e_state document — run scripts/payments-e2e-setup.ts first");
    process.exitCode = 1;
  } else {
    const booking = await db
      .collection("bookings")
      .findOne({ _id: new ObjectId(String(state.bookingId)) });
    const payment = await db.collection("payments").findOne({ bookingId: state.bookingId });

    console.log("booking:", booking && {
      bookingRef: booking.bookingRef,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
    });
    console.log("payment:", payment && {
      transactionId: payment.transactionId,
      status: payment.status,
      amount: payment.amount,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      stripeSessionId: payment.stripeSessionId,
      paidAt: payment.paidAt,
    });
    if (!payment) console.log("payment row: MISSING");
  }
} finally {
  await disconnectFromMongoDB();
}
