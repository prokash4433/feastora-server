/** TEMPORARY: inspect payment/booking state for the Stripe webhook diagnosis. */
import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";

async function main(): Promise<void> {
  await connectToMongoDB();

  const payments = await db
    .collection("payments")
    .find({})
    .sort({ createdAt: -1 })
    .limit(8)
    .toArray();
  console.log("recent payments:");
  for (const p of payments) {
    console.log({
      transactionId: p.transactionId,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      bookingId: p.bookingId,
      stripeSessionId: p.stripeSessionId ?? null,
      stripePaymentIntentId: p.stripePaymentIntentId ?? null,
      failureReason: p.failureReason ?? null,
      paidAt: p.paidAt ?? null,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    });
  }

  const byStatus = await db
    .collection("payments")
    .aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }])
    .toArray();
  console.log("payments by status:", byStatus.map((s) => `${s._id}=${s.n}`).join(", "));

  const bookings = await db
    .collection("bookings")
    .find({})
    .project({ bookingRef: 1, bookingStatus: 1, paymentStatus: 1, totalAmount: 1, currency: 1, customerId: 1 })
    .sort({ createdAt: -1 })
    .limit(8)
    .toArray();
  console.log("recent bookings:");
  for (const b of bookings) console.log(b);

  const bkByPay = await db
    .collection("bookings")
    .aggregate([{ $group: { _id: "$paymentStatus", n: { $sum: 1 } } }])
    .toArray();
  console.log("bookings by paymentStatus:", bkByPay.map((s) => `${s._id}=${s.n}`).join(", "));

  await disconnectFromMongoDB();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
