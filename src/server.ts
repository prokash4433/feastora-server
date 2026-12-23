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

import { createApp } from "./app.js";
import { connectToMongoDB } from "./config/database.js";
import { ensureIndexes } from "./db/indexes.js";

const app = createApp();
const port = Number(process.env.PORT) || 5000;

async function start(): Promise<void> {
  await connectToMongoDB();
  await ensureIndexes().catch((err) => {
    console.warn("Index creation warning:", err);
  });
  app.listen(port, () => {
    console.log(`Feastora API listening on http://localhost:${port}`);
  });
}

void start();
