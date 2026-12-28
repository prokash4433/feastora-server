/**
 * TEMPORARY E2E fixture helper — sets the test booking's status and reports
 * its payment rows. Delete after the Stripe end-to-end run.
 *
 * Run: npx tsx scripts/e2e-fixture.ts <bookingRef> <status>
 */
import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";

const [bookingRef, status] = process.argv.slice(2);

async function main(): Promise<void> {
  if (!bookingRef || !status) {
    console.error("usage: npx tsx scripts/e2e-fixture.ts <bookingRef> <status>");
    process.exitCode = 1;
    return;
  }
  await connectToMongoDB();

  const booking = await db.collection("bookings").findOne({ bookingRef });
  if (!booking) {
    console.error(`booking ${bookingRef} not found`);
    process.exitCode = 1;
    await disconnectFromMongoDB();
    return;
  }

  const payments = await db
    .collection("payments")
    .find({ bookingId: booking._id.toString() })
    .toArray();

  console.log("before:", {
    status: booking.bookingStatus,
    paymentStatus: booking.paymentStatus,
    total: booking.totalAmount,
    currency: booking.currency,
    payments: payments.map((p) => ({
      transactionId: p.transactionId,
      status: p.status,
      stripeSessionId: p.stripeSessionId ?? null,
      amount: p.amount,
      guestCount: p.guestCount ?? null,
      pricePerPerson: p.pricePerPerson ?? null,
    })),
  });

  if (status !== "keep") {
    const res = await db
      .collection("bookings")
      .updateOne({ _id: booking._id }, { $set: { bookingStatus: status } });
    console.log(`updated bookingStatus -> ${status} (matched ${res.matchedCount})`);
  }

  if (status === "keep" && booking.paymentStatus !== "Paid") {
    // A leftover in-flight attempt would be reused; close it so this run
    // creates a fresh Stripe Checkout Session.
    const res = await db
      .collection("payments")
      .updateMany(
        { bookingId: booking._id.toString(), status: "Pending" },
        { $set: { status: "Failed", failureReason: "Closed by E2E fixture reset." } },
      );
    console.log(`closed stale Pending attempts: ${res.modifiedCount}`);
  }

  const after = await db.collection("bookings").findOne({ _id: booking._id });
  console.log("after:", {
    status: after?.bookingStatus,
    paymentStatus: after?.paymentStatus,
  });

  await disconnectFromMongoDB();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
