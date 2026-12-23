import { z } from "zod";

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export const checkoutSchema = z.object({
  bookingId: z.string().trim().regex(OBJECT_ID_REGEX, "Invalid booking id"),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

export const managerPaymentsQuerySchema = z.object({
  status: z.enum(["Paid", "Pending", "Failed", "Refunded"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type ManagerPaymentsQuery = z.infer<typeof managerPaymentsQuerySchema>;
