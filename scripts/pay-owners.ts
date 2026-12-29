import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
import { ObjectId } from "mongodb";
async function main() {
  await connectToMongoDB();
  for (const id of ["6b33ecf7e450eb143f4e7850","6b329339ca61c596288ff806","6b336757113131ea953e83f4"]) {
    const b = await db.collection("bookings").findOne({ _id: new ObjectId(id) });
    if (!b) { console.log(id, "booking missing"); continue; }
    const u = await db.collection("user").findOne({ _id: b.customerId });
    console.log({ booking: id, ref: b.bookingRef, bookingStatus: b.bookingStatus, paymentStatus: b.paymentStatus, total: b.totalAmount, currency: b.currency, customer: u?.email, name: u?.name });
  }
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
