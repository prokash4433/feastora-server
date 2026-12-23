import {
  getManagerDashboardSummary,
  type ManagerDashboardStats,
} from "./analytics.repository.js";
import type { ManagerAnalyticsQuery } from "./analytics.validation.js";

export async function getManagerAnalytics(
  managerId: string,
  query: ManagerAnalyticsQuery,
): Promise<ManagerDashboardStats> {
  return getManagerDashboardSummary(managerId, query);
}
