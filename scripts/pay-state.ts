import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
import { ObjectId } from "mongodb";
async function main() {
  await connectToMongoDB();
  const p = await db.collection("payments").findOne({ transactionId: "TXN-MY8ZABRJ-F886FD56" });
  console.log("payment:", { status: p?.status, paidAt: p?.paidAt, updatedAt: p?.updatedAt, pi: p?.stripePaymentIntentId });
  const b = await db.collection("bookings").findOne({ _id: new ObjectId("6b33ecf7e450eb143f4e7850") });
  console.log("booking:", { paymentStatus: b?.paymentStatus, updatedAt: b?.updatedAt });
  const now = new Date();
  console.log("now:", now.toISOString());
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
