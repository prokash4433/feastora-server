import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
async function main() {
  await connectToMongoDB();
  const byStatus = await db.collection("payments").aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
  console.log("payments by status:", byStatus.map((s) => `${s._id}=${s.n}`).join(", "));
  const pending = await db.collection("payments").find({ status: "Pending" }).project({ transactionId: 1, bookingId: 1, customerId: 1, managerId: 1, amount: 1, currency: 1, stripeSessionId: 1, createdAt: 1 }).toArray();
  console.log("pending count:", pending.length);
  for (const p of pending) console.log(p);
  const bkByPay = await db.collection("bookings").aggregate([{ $group: { _id: "$paymentStatus", n: { $sum: 1 } } }]).toArray();
  console.log("bookings by paymentStatus:", bkByPay.map((s) => `${s._id}=${s.n}`).join(", "));
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
