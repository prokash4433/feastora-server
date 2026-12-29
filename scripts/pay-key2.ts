import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
async function main() {
  await connectToMongoDB();
  const d: any = await db.collection("jwks").findOne({});
  const s: string = d.privateKey;
  console.log("first60:", JSON.stringify(s.slice(0, 60)));
  console.log("last30:", JSON.stringify(s.slice(-30)));
  console.log("has PEM:", s.includes("BEGIN"), "has newline:", s.includes("\n"), "has colon:", s.includes(":"));
  console.log("charcode sample:", [...s.slice(0, 6)].map((c: string) => c.charCodeAt(0)));
  await disconnectFromMongoDB();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
