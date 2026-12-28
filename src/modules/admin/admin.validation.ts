import { z } from "zod";

export const dateRangeSchema = z.enum(["7d", "30d", "6m", "12m"]).default("30d");

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(""),
  sortBy: z.string().trim().optional().default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const managersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["all", "active", "suspended"]).default("all"),
});

export const createManagerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  businessProfile: z
    .object({
      businessName: z.string().trim().min(2).max(120).optional(),
      businessDescription: z.string().trim().max(1000).optional(),
      businessAddress: z.string().trim().max(200).optional(),
      businessPhone: z.string().trim().max(30).optional(),
      businessEmail: z.string().trim().email().optional(),
    })
    .optional(),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  businessProfile: z
    .object({
      businessName: z.string().trim().max(120).optional(),
      businessDescription: z.string().trim().max(1000).optional(),
      businessAddress: z.string().trim().max(200).optional(),
      businessPhone: z.string().trim().max(30).optional(),
      businessEmail: z.string().trim().email().optional(),
    })
    .optional(),
});

export const updateStatusSchema = z.object({
  status: z.enum(["active", "suspended"]),
});

export const updateRoleSchema = z.object({
  role: z.enum(["customer", "manager", "admin"]),
});

export const customersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["all", "active", "suspended"]).default("all"),
  role: z.enum(["all", "customer", "manager", "admin"]).default("all"),
});

export const packagesQuerySchema = paginationQuerySchema.extend({
  category: z.string().trim().optional().default(""),
  managerId: z.string().trim().optional().default(""),
  visibility: z.enum(["all", "visible", "hidden"]).default("all"),
  status: z.enum(["all", "active", "inactive"]).default("all"),
});

export const updatePackageAdminSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(2000).optional(),
  pricePerPerson: z.coerce.number().positive().optional(),
  minGuestCount: z.coerce.number().int().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
  isVisible: z.boolean().optional(),
});

export const updatePackageVisibilitySchema = z.object({
  isVisible: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(80),
  description: z.string().trim().max(500).optional().default(""),
  image: z.string().trim().max(500).optional().default(""),
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  image: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional(),
});

export const updateCategoryStatusSchema = z.object({
  isActive: z.boolean(),
});

export const bookingsQuerySchema = paginationQuerySchema.extend({
  managerId: z.string().trim().optional().default(""),
  bookingStatus: z.string().trim().optional().default("all"),
  paymentStatus: z.string().trim().optional().default("all"),
  eventDate: z.string().trim().optional().default(""),
  // Query strings arrive as "true"/"false"; the reported-bookings handler
  // merges a real boolean. `z.coerce.boolean()` would turn the string
  // "false" into `true` (Boolean("false") === true) and silently filter
  // every booking list down to reported-only rows.
  reportedOnly: z
    .union([z.boolean(), z.literal("true"), z.literal("false")])
    .optional()
    .default(false)
    .transform((v) => v === true || v === "true"),
});

export const updateBookingStatusSchema = z.object({
  // "Preparation" exists in the database (set by the booking flow) and in
  // the analytics aggregation — the enum must allow it or an admin can never
  // move a booking back to that state (and revert paths fail with 400).
  // "Rejected" is part of `BookingStatus` (src/types/index.ts) for the same
  // reason: a manager may have rejected the request, and the admin status
  // console plus the investigation-note save must still be able to write it.
  bookingStatus: z.enum([
    "Pending",
    "Confirmed",
    "Preparation",
    "In Progress",
    "Completed",
    "Rejected",
    "Cancelled",
    "Flagged",
  ]),
  adminNotes: z.string().trim().max(500).optional(),
});

export const transactionsQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().optional().default("all"),
  paymentMethod: z.string().trim().optional().default("all"),
  dateFrom: z.string().trim().optional().default(""),
  dateTo: z.string().trim().optional().default(""),
});
