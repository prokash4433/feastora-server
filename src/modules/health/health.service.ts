import { getMongoState } from "../../config/database.js";

export interface HealthReport {
  status: "ok" | "degraded";
  service: string;
  environment: string;
  database: string;
  uptimeSeconds: number;
  timestamp: string;
}

/** Business logic for the health check, kept out of the controller. */
export function getHealthReport(): HealthReport {
  const database = getMongoState();

  return {
    status: database === "connected" ? "ok" : "degraded",
    service: "feastora-server",
    environment: process.env.NODE_ENV ?? "development",
    database,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}
