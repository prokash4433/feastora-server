import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
async function main() {
  await connectToMongoDB();
  const cols = (await db.listCollections().toArray()).map((c) => c.name);
  console.log("collections:", cols.join(", "));
  const kv = await db.collection("keyvalue").find({}).project({ key: 1 }).toArray();
  console.log("keyvalue keys:", kv.map((k) => k.key));
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
