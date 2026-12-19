import type { Server } from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectMongo, disconnectMongo } from "./config/database.js";
import { logger } from "./utils/logger.js";

async function bootstrap(): Promise<void> {
  const app = createApp();

  try {
    await connectMongo(env.MONGODB_URI);
  } catch (error) {
    if (env.isProduction) {
      logger.error("MongoDB connection failed in production - exiting.", error);
      process.exit(1);
    }
    logger.warn(
      "MongoDB unreachable - API starts anyway (development only). " +
        "Health endpoint will report status=degraded.",
    );
  }

  const server: Server = app.listen(env.PORT, () => {
    logger.info(`Feastora API listening on http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string) => () => {
    logger.info(`${signal} received - shutting down gracefully...`);
    server.close(async () => {
      await disconnectMongo();
      process.exit(0);
    });
    // Force exit if connections refuse to close.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", shutdown("SIGINT"));
  process.on("SIGTERM", shutdown("SIGTERM"));
}

bootstrap().catch((error) => {
  logger.error("Server failed to start", error);
  process.exit(1);
});
