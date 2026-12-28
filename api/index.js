/**
 * Vercel serverless entry for the Express API.
 *
 * `vercel.json` rewrites every request to this function, so the whole Express
 * app (health, /api/v1/*, JSON 404 envelope, error handler) runs as one
 * serverless function. `src/server.ts` (the long-lived `listen()` bootstrap)
 * is intentionally NOT imported here — Vercel owns the socket.
 *
 * Database: `connectToMongoDB()` is cached across warm invocations at module
 * scope (the driver in `src/config/database.ts is reconnect-safe), so only
 * the first request of a cold start pays the Atlas handshake. On failure the
 * request pipeline continues and answers with the normal error envelope while
 * `GET /api/v1/health` reports `degraded` — same contract as local dev.
 *
 * Build: `vercel.json` sets `buildCommand: npm run build`, which compiles
 * `src/` to `dist/` (ESM, package.json "type": "module") before this file is
 * bundled — which is why the imports below point at `../dist/*.js`.
 */
import createApp from "../dist/app.js";
import { connectToMongoDB } from "../dist/config/database.js";
import { ensureIndexes } from "../dist/db/indexes.js";

const app = createApp();

/** One connection attempt per cold start; reset on failure so the next request retries. */
let connection;
let indexesReady = false;

function ensureDb() {
  if (!connection) {
    connection = connectToMongoDB()
      .then(async (client) => {
        if (!indexesReady) {
          await ensureIndexes().catch(() => undefined);
          indexesReady = true;
        }
        return client;
      })
      .catch((err) => {
        connection = undefined;
        throw err;
      });
  }
  return connection;
}

app.use(async (_req, _res, next) => {
  try {
    await ensureDb();
    next();
  } catch {
    // Database unreachable: let handlers run — they fail with the uniform
    // error envelope and the health endpoint reports status=degraded.
    next();
  }
});

export default app;
