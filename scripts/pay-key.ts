import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
async function main() {
  await connectToMongoDB();
  const d: any = await db.collection("jwks").findOne({});
  const privHex: string = d.privateKey;
  console.log("privateKey hex len:", privHex.length, "even:", privHex.length % 2 === 0);
  const bytes = Buffer.from(privHex, "hex");
  console.log("decoded len:", bytes.length, "first bytes:", bytes.subarray(0, 12).toString("hex"));
  console.log("publicKey:", d.publicKey);
  console.log("alg:", d.alg, "crv:", d.crv);
  const env = await import("../src/config/env.js");
  console.log("betterAuthUrl:", env.env.betterAuthUrl);
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
