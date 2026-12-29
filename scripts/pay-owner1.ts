import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
import { ObjectId } from "mongodb";
async function main() {
  await connectToMongoDB();
  const b = await db.collection("bookings").findOne({ _id: new ObjectId("6b33ecf7e450eb143f4e7850") });
  console.log("customerId:", JSON.stringify(b?.customerId), typeof b?.customerId);
  const cid = b?.customerId;
  let u: any = null;
  if (typeof cid === "string" && ObjectId.isValid(cid)) u = await db.collection("user").findOne({ _id: new ObjectId(cid) });
  else if (cid instanceof ObjectId) u = await db.collection("user").findOne({ _id: cid });
  else if (typeof cid === "string") u = await db.collection("user").findOne({ $or: [{ email: cid }, { id: cid }] });
  console.log("user:", u ? { id: u.id ?? u._id, email: u.email, name: u.name, role: u.role } : null);
  // also list a couple of user docs to see schema
  const some = await db.collection("user").find({}).project({ email: 1, name: 1, role: 1, id: 1 }).limit(8).toArray();
  console.log("users:", some);
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
