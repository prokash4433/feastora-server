import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
async function main() {
  await connectToMongoDB();
  const docs = await db.collection("jwks").find({}).toArray();
  for (const d of docs) {
    const shape: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(d)) {
      shape[k] = typeof v === "string" ? `string(len=${v.length}, head=${v.slice(0, 20)}...)` : typeof v;
    }
    console.log(shape);
  }
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
