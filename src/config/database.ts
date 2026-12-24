import { MongoClient } from "mongodb";
import "dotenv/config";

function resolveMongoUri(): string {
  if (process.env.MONGODB_URI) {
    return process.env.MONGODB_URI;
  }
  if (process.env.DB_USER && process.env.DB_PASS) {
    return `mongodb://${process.env.DB_USER}:${process.env.DB_PASS}@ac-vwspxhc-shard-00-00.oc3n5pn.mongodb.net:27017,ac-vwspxhc-shard-00-01.oc3n5pn.mongodb.net:27017,ac-vwspxhc-shard-00-02.oc3n5pn.mongodb.net:27017/feastoraDB?ssl=true&replicaSet=atlas-282ki6-shard-0&authSource=admin`;
  }
  return "mongodb://127.0.0.1:27017/feastoraDB";
}

/**
 * Database name taken from the URI path when one is present, falling back to
 * `feastoraDB`. Resolving it the same way the Next.js auth adapter does
 * (`feastora-client/src/lib/mongo.ts`) guarantees the API, Better Auth and
 * the seed script always read and write the SAME database in every
 * environment — a mismatch here makes registered users invisible to the API.
 */
function resolveDbName(uri: string): string {
  try {
    // `new URL()` rejects multi-host mongodb:// URIs, so parse by hand:
    // drop the query, the scheme and any userinfo, then read the path segment.
    const withoutQuery = uri.split("?")[0] ?? uri;
    const withoutScheme = withoutQuery.replace(/^mongodb(\+srv)?:\/\//i, "");
    const afterUserInfo = withoutScheme.replace(/^.*@/, "");
    const segments = afterUserInfo.split("/");
    const name = segments.length > 1 ? segments[1] : "";
    return name || "feastoraDB";
  } catch {
    return "feastoraDB";
  }
}

const mongoUri = resolveMongoUri();

const client = new MongoClient(mongoUri, {
  serverSelectionTimeoutMS: 5_000,
  maxPoolSize: 10,
});

let connected = false;
let inFlight: Promise<MongoClient> | null = null;

/**
 * Keep the health endpoint honest without polling of our own.
 *
 * After the first successful connection the driver monitors the cluster every
 * 10 s, so a later outage — and the recovery from it — flips `connected` on
 * its own. Without this, `GET /api/v1/health` would keep reporting `ok`
 * forever after the first successful connect, even with MongoDB gone.
 */
client.on("serverHeartbeatSucceeded", () => {
  connected = true;
});
client.on("serverHeartbeatFailed", () => {
  connected = false;
});

/**
 * Connect (or re-connect). Safe to call concurrently — overlapping calls
 * share one attempt — and safe to call again after a failure: the driver
 * releases its connection lock in a `finally`, so the next call builds a
 * fresh topology. That is what lets `server.ts` retry in the background
 * until MongoDB comes back instead of crashing at boot.
 */
export async function connectToMongoDB(): Promise<MongoClient> {
  if (inFlight) return inFlight;

  const attempt = (async () => {
    try {
      await client.connect();
      connected = true;
      console.log("You successfully connected to MongoDB!");
      return client;
    } catch (err) {
      connected = false;
      console.error("MongoDB connection failed:", err);
      throw err;
    } finally {
      inFlight = null;
    }
  })();

  inFlight = attempt;
  // Callers await their own reference to this promise; the extra handler
  // only stops a rejection being reported as unhandled if one is dropped.
  attempt.catch(() => undefined);

  return attempt;
}

/** Human-readable connection state for the health endpoint (health.service). */
export function getMongoState(): string {
  return connected ? "connected" : "disconnected";
}

export const db = client.db(resolveDbName(mongoUri));

// Call this only when your application terminates
export async function disconnectFromMongoDB() {
  connected = false;
  await client.close();
}
