import mongoose from "mongoose";
import { logger } from "../utils/logger.js";

const STATE_LABELS: Record<number, string> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

/**
 * Establish the MongoDB connection. Throws on failure so the caller decides
 * the policy (fail fast in production, warn and continue in development).
 */
export async function connectMongo(uri: string): Promise<void> {
  mongoose.set("strictQuery", true);

  mongoose.connection.on("error", (error) => {
    logger.error("MongoDB connection error", error);
  });
  mongoose.connection.on("disconnected", () => {
    logger.warn("MongoDB disconnected");
  });

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  logger.info(`MongoDB connected: ${mongoose.connection.name}`);
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info("MongoDB disconnected");
  }
}

/** Human-readable connection state for the health endpoint. */
export function getMongoState(): string {
  return STATE_LABELS[mongoose.connection.readyState] ?? "unknown";
}
