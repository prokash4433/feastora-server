// import type { Server } from "node:http";

// import { env } from "./config/env.js";
// // import { connectMongo, disconnectMongo } from "./config/database.js";
// import { logger } from "./utils/logger.js";
// import { createApp } from "./app.js";
// import { connectToMongoDB, disconnectFromMongoDB } from "./config/database.js";

// async function bootstrap(): Promise<void> {
//   const app = createApp();

//   try {
//     await connectToMongoDB(env.MONGODB_URI);
//   } catch (error) {
//     if (env.isProduction) {
//       logger.error("MongoDB connection failed in production - exiting.", error);
//       process.exit(1);
//     }
//     logger.warn(
//       "MongoDB unreachable - API starts anyway (development only). " +
//         "Health endpoint will report status=degraded.",
//     );
//   }

//   const server: Server = app.listen(env.PORT, () => {
//     logger.info(`Feastora API listening on http://localhost:${env.PORT}`);
//   });

//   const shutdown = (signal: string) => () => {
//     logger.info(`${signal} received - shutting down gracefully...`);
//     server.close(async () => {
//       await disconnectFromMongoDB();
//       process.exit(0);
//     });
//     // Force exit if connections refuse to close.
//     setTimeout(() => process.exit(1), 10_000).unref();
//   };

//   process.on("SIGINT", shutdown("SIGINT"));
//   process.on("SIGTERM", shutdown("SIGTERM"));
// }

// bootstrap().catch((error) => {
//   logger.error("Server failed to start", error);
//   process.exit(1);
// });

// app.listen(PORT, () =>{
//   connectToMongoDB()
// });

// NOTE: the commented-out bootstrap above is the original Stage-1 entry
// point; kept untouched while the quick-start variant below is in use.

import { createServer } from "node:http";
import { createApp } from "./app.js";
import { connectToMongoDB, disconnectFromMongoDB } from "./config/database.js";
import { env } from "./config/env.js";
import { ensureIndexes } from "./db/indexes.js";

const app = createApp();
const port = env.PORT;

/** Cleanup callbacks (retry timers, …) run on graceful shutdown. */
const shutdownHooks: Array<() => void> = [];

/**
 * Connect to MongoDB before listening.
 *
 *  - Production: a failed connection is fatal (fail fast, README §Status).
 *  - Development/test: the API starts anyway and the health endpoint reports
 *    `status: "degraded"`; a background timer keeps retrying so the server
 *    recovers on its own when the database comes back — the API never stays
 *    down (and pages never see "Failed to fetch") just because MongoDB was
 *    unreachable for a moment at boot.
 */
async function connectOrDegrade(): Promise<void> {
  try {
    await connectToMongoDB();
    await ensureIndexes().catch((err) => {
      console.warn("Index creation warning:", err);
    });
    return;
  } catch (err) {
    if (env.isProduction) {
      console.error("MongoDB connection failed in production - exiting.", err);
      process.exit(1);
    }
    console.warn(
      "MongoDB unreachable - API starts anyway (development only). " +
        "Health endpoint will report status=degraded. Retrying every 15s...",
    );
  }

  const retry = setInterval(() => {
    connectToMongoDB()
      .then(async () => {
        clearInterval(retry);
        console.log("MongoDB connection established.");
        await ensureIndexes().catch((err) => {
          console.warn("Index creation warning:", err);
        });
      })
      .catch(() => {
        /* still unreachable — try again on the next tick */
      });
  }, 15_000);
  retry.unref();
  shutdownHooks.push(() => clearInterval(retry));
}

async function start(): Promise<void> {
  await connectOrDegrade();

  // `maxHeaderSize` is the fix for the recurring HTTP 431: Node's 16 KiB
  // default is smaller than a well-used `localhost` cookie jar (the browser
  // sends the same cookies to :3000 and :5000), and its 431 answer carries no
  // body — browsers render that as "This page isn't working". Keep this in
  // step with the client's `--max-http-header-size`.
  const server = createServer({ maxHeaderSize: env.maxHttpHeaderSize }, app);

  // Requests the HTTP parser rejects (oversized headers, malformed lines) are
  // destroyed by Node's default handler with no response — the browser then
  // shows a bare "Failed to fetch". Log them and answer with a real status so
  // the failure is visible on both sides.
  server.on("clientError", (error: Error, socket) => {
    const remote =
      "remoteAddress" in socket && typeof socket.remoteAddress === "string"
        ? socket.remoteAddress
        : "?";
    console.warn(`[http] clientError from ${remote}: ${error.message}`);
    if (socket.writable) {
      const status = /header/i.test(error.message) ? "431" : "400";
      const text = status === "431" ? "Request Header Fields Too Large" : "Bad Request";
      socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
    }
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error(`\n[server] Port ${port} is already in use.`);
      console.error("         Another Feastora API (or a stale process) is still running.");
      console.error(`         Find it with:  netstat -ano | findstr :${port}`);
      console.error(`         or:           lsof -nP -iTCP:${port} -sTCP:LISTEN`);
      console.error("         Stop that process, or start on another port:");
      console.error(`           PORT=${port + 1} npm run dev\n`);
      process.exit(1);
    }
    console.error("[server] HTTP server error:", error);
    process.exit(1);
  });

  // `listen()` reports bind failures asynchronously through the "error"
  // listener registered above, so no extra promise wrapper is needed.
  server.listen(port, () => {
    const address = server.address();
    const bound =
      typeof address === "object" && address !== null
        ? `${address.address}:${address.port}`
        : String(address ?? port);
    console.log(`Feastora API listening on http://localhost:${port} (bound ${bound})`);
  });

  const shutdown = (signal: string) => () => {
    console.log(`${signal} received — shutting down gracefully...`);
    for (const hook of shutdownHooks) hook();
    server.close(async () => {
      await disconnectFromMongoDB().catch(() => undefined);
      process.exit(0);
    });
    // Force-exit if open connections refuse to drain (see the unref'd timer
    // below — it only ever runs while the server still holds the loop open).
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", shutdown("SIGINT"));
  process.on("SIGTERM", shutdown("SIGTERM"));
}

/**
 * Process-level safety net.
 *
 * Every request is already wrapped in `asyncHandler`, so these only catch
 * stray work outside the request pipeline (index creation, background timers,
 * driver callbacks). Without them Node's default behaviour is to print a raw
 * stack trace and take the whole API down — which is exactly the "server just
 * stopped responding" symptom this file exists to prevent.
 */
process.on("unhandledRejection", (reason) => {
  console.error("[process] Unhandled promise rejection (server keeps running):", reason);
});

process.on("uncaughtException", (error) => {
  console.error("[process] Uncaught exception — shutting down:", error);
  process.exit(1);
});

start().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
