import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
async function main() {
  await connectToMongoDB();
  const d: any = await db.collection("jwks").findOne({});
  const hex: string = (d.privateKey as string).slice(1, -1);
  console.log("stripped hex len:", hex.length, "bytes:", hex.length / 2);
  const bytes = Buffer.from(hex, "hex");
  console.log("decoded:", bytes.length, "first byte:", bytes[0]?.toString(16), "head:", bytes.subarray(0, 8).toString("hex"));
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
