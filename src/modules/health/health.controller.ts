import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { getHealthReport } from "./health.service.js";

export function getHealth(_req: Request, res: Response): void {
  const report = getHealthReport();
  const statusCode = report.status === "ok" ? 200 : 503;
  sendSuccess(res, report, "Feastora API health check", statusCode);
}
