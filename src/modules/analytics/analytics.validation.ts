import { z } from "zod";

export const managerAnalyticsQuerySchema = z.object({
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
});

export type ManagerAnalyticsQuery = z.infer<typeof managerAnalyticsQuerySchema>;
