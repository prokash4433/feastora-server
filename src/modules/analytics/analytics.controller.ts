import type { RequestHandler } from "express";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { AppError } from "../../utils/app-error.js";
import { getManagerAnalytics } from "./analytics.service.js";
import { managerAnalyticsQuerySchema } from "./analytics.validation.js";

export const getManagerAnalyticsHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const query = managerAnalyticsQuerySchema.parse(req.query);
  const stats = await getManagerAnalytics(req.user.id, query);
  sendSuccess(res, stats, "OK");
});
