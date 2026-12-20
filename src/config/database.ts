import { MongoClient } from "mongodb";
import "dotenv/config";

const client = new MongoClient(
  `mongodb://${process.env.DB_USER}:${process.env.DB_PASS}@ac-vwspxhc-shard-00-00.oc3n5pn.mongodb.net:27017,ac-vwspxhc-shard-00-01.oc3n5pn.mongodb.net:27017,ac-vwspxhc-shard-00-02.oc3n5pn.mongodb.net:27017/?ssl=true&replicaSet=atlas-282ki6-shard-0&authSource=admin`,
);

let connected = false;

export async function connectToMongoDB() {
  try {
    await client.connect();
    connected = true;
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    connected = false;
    console.dir(err);
  }
}

/** Human-readable connection state for the health endpoint (health.service). */
export function getMongoState(): string {
  return connected ? "connected" : "disconnected";
}

export const db = client.db("feastoraDB");

// Call this only when your application terminates
export async function disconnectFromMongoDB() {
  connected = false;
  await client.close();
}
