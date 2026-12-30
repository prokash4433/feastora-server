import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import { sendSuccess } from "../../utils/api-response.js";
import * as adminService from "./admin.service.js";
import {
  bookingsQuerySchema,
  createCategorySchema,
  createManagerSchema,
  customersQuerySchema,
  dateRangeSchema,
  managersQuerySchema,
  packagesQuerySchema,
  paginationQuerySchema,
  transactionsQuerySchema,
  updateBookingStatusSchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
  updatePackageAdminSchema,
  updatePackageVisibilitySchema,
  updateRoleSchema,
  updateStatusSchema,
  updateUserSchema,
} from "./admin.validation.js";

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

// Dashboard
export async function getStatsHandler(req: Request, res: Response) {
  const range = dateRangeSchema.parse(req.query.range);
  const data = await adminService.getDashboardStats(range);
  sendSuccess(res, data, "Admin dashboard stats");
}

export async function getRevenueHandler(req: Request, res: Response) {
  const range = dateRangeSchema.parse(req.query.range);
  const data = await adminService.getRevenueAnalytics(range);
  sendSuccess(res, data, "Revenue analytics");
}

export async function getBookingsAnalyticsHandler(req: Request, res: Response) {
  const range = dateRangeSchema.parse(req.query.range);
  const data = await adminService.getBookingAnalytics(range);
  sendSuccess(res, data, "Booking analytics");
}

export async function getUserGrowthHandler(req: Request, res: Response) {
  const range = dateRangeSchema.parse(req.query.range);
  const data = await adminService.getUserGrowthAnalytics(range);
  sendSuccess(res, data, "User growth analytics");
}

export async function getActivitiesHandler(_req: Request, res: Response) {
  const data = await adminService.getRecentActivities();
  sendSuccess(res, data, "Recent platform activities");
}

// Managers
export async function listManagersHandler(req: Request, res: Response) {
  const query = managersQuerySchema.parse(req.query);
  const data = await adminService.listManagers(query);
  sendSuccess(res, data, "Managers list");
}

export async function createManagerHandler(req: Request, res: Response) {
  const body = createManagerSchema.parse(req.body);
  const data = await adminService.createManager(body);
  sendSuccess(res, data, "Manager created", 201);
}

export async function getManagerHandler(req: Request, res: Response) {
  const data = await adminService.getManagerDetail(paramId(req));
  sendSuccess(res, data, "Manager details");
}

export async function updateManagerHandler(req: Request, res: Response) {
  const body = updateUserSchema.parse(req.body);
  const data = await adminService.updateManager(paramId(req), body);
  sendSuccess(res, data, "Manager updated");
}

export async function updateManagerStatusHandler(req: Request, res: Response) {
  const body = updateStatusSchema.parse(req.body);
  const data = await adminService.updateManagerStatus(paramId(req), body.status);
  sendSuccess(res, data, "Manager status updated");
}

export async function deleteManagerHandler(req: Request, res: Response) {
  const data = await adminService.deleteManager(paramId(req));
  sendSuccess(res, data, "Manager deleted");
}

// Customers
export async function listCustomersHandler(req: Request, res: Response) {
  const query = customersQuerySchema.parse(req.query);
  const data = await adminService.listCustomers(query);
  sendSuccess(res, data, "Customers list");
}

export async function getCustomerHandler(req: Request, res: Response) {
  const data = await adminService.getCustomerDetail(paramId(req));
  sendSuccess(res, data, "Customer details");
}

export async function updateCustomerHandler(req: Request, res: Response) {
  const body = updateUserSchema.parse(req.body);
  const data = await adminService.updateCustomer(paramId(req), body);
  sendSuccess(res, data, "Customer updated");
}

export async function changeCustomerRoleHandler(req: Request, res: Response) {
  const body = updateRoleSchema.parse(req.body);
  const data = await adminService.changeCustomerRole(
    paramId(req),
    body.role,
    req.user!.id,
  );
  sendSuccess(res, data, "User role updated");
}

export async function updateCustomerStatusHandler(req: Request, res: Response) {
  const body = updateStatusSchema.parse(req.body);
  const data = await adminService.updateCustomerStatus(
    paramId(req),
    body.status,
    req.user!.id,
  );
  sendSuccess(res, data, "User status updated");
}

export async function deleteCustomerHandler(req: Request, res: Response) {
  const data = await adminService.deleteCustomer(paramId(req), req.user!.id);
  sendSuccess(res, data, "User deleted");
}

// Packages
export async function listPackagesHandler(req: Request, res: Response) {
  const query = packagesQuerySchema.parse(req.query);
  const data = await adminService.listPackages(query);
  sendSuccess(res, data, "Packages list");
}

export async function getPackageHandler(req: Request, res: Response) {
  const data = await adminService.getPackageDetail(paramId(req));
  sendSuccess(res, data, "Package details");
}

export async function updatePackageHandler(req: Request, res: Response) {
  const body = updatePackageAdminSchema.parse(req.body);
  const data = await adminService.updatePackage(paramId(req), body);
  sendSuccess(res, data, "Package updated");
}

export async function updatePackageVisibilityHandler(req: Request, res: Response) {
  const body = updatePackageVisibilitySchema.parse(req.body);
  const data = await adminService.updatePackage(paramId(req), body);
  sendSuccess(res, data, "Package visibility updated");
}

export async function deletePackageHandler(req: Request, res: Response) {
  const data = await adminService.deletePackage(paramId(req), req.user!.id);
  sendSuccess(
    res,
    data,
    data.archived
      ? `Package archived — ${data.bookingCount} existing booking(s) preserved.`
      : "Package deleted",
  );
}

// Categories
export async function listCategoriesHandler(req: Request, res: Response) {
  const query = paginationQuerySchema.parse(req.query);
  const data = await adminService.listCategories(query);
  sendSuccess(res, data, "Categories list");
}

export async function createCategoryHandler(req: Request, res: Response) {
  const body = createCategorySchema.parse(req.body);
  const data = await adminService.createCategory(body);
  sendSuccess(res, data, "Category created", 201);
}

export async function getCategoryHandler(req: Request, res: Response) {
  const data = await adminService.getCategoryDetail(paramId(req));
  sendSuccess(res, data, "Category details");
}

export async function updateCategoryHandler(req: Request, res: Response) {
  const body = updateCategorySchema.parse(req.body);
  const data = await adminService.updateCategory(paramId(req), body);
  sendSuccess(res, data, "Category updated");
}

export async function updateCategoryStatusHandler(req: Request, res: Response) {
  const body = updateCategoryStatusSchema.parse(req.body);
  const data = await adminService.updateCategory(paramId(req), {
    isActive: body.isActive,
  });
  sendSuccess(res, data, "Category status updated");
}

export async function deleteCategoryHandler(req: Request, res: Response) {
  const data = await adminService.deleteCategory(paramId(req));
  sendSuccess(res, data, "Category deleted");
}

// Bookings
export async function listBookingsHandler(req: Request, res: Response) {
  const query = bookingsQuerySchema.parse(req.query);
  const data = await adminService.listBookings(query);
  sendSuccess(res, data, "Bookings list");
}

export async function listReportedBookingsHandler(req: Request, res: Response) {
  const query = bookingsQuerySchema.parse({ ...req.query, reportedOnly: true });
  const data = await adminService.listBookings(query);
  sendSuccess(res, data, "Reported bookings list");
}

export async function getBookingHandler(req: Request, res: Response) {
  const data = await adminService.getBookingDetail(paramId(req));
  sendSuccess(res, data, "Booking details");
}

export async function updateBookingStatusHandler(req: Request, res: Response) {
  // FR-067 / FR-084: nobody — admin included — may set a payment status by
  // hand. Only the signed Stripe webhook (and the API retrieval fallback)
  // ever writes `paymentStatus`, so an explicit request for it is refused
  // outright instead of being silently dropped by the schema.
  const raw = req.body as Record<string, unknown> | undefined;
  if (raw && typeof raw === "object" && "paymentStatus" in raw) {
    throw new AppError(
      400,
      "Payment status can only change after server-side payment verification.",
      "PAYMENT_STATUS_IMMUTABLE",
    );
  }
  const body = updateBookingStatusSchema.parse(req.body);
  const data = await adminService.updateBookingStatus(
    paramId(req),
    body.bookingStatus,
    body.adminNotes,
  );
  sendSuccess(res, data, "Booking status updated");
}

// Transactions
export async function listTransactionsHandler(req: Request, res: Response) {
  const query = transactionsQuerySchema.parse(req.query);
  const data = await adminService.listTransactions(query);
  sendSuccess(res, data, "Transactions list");
}

export async function getTransactionHandler(req: Request, res: Response) {
  const data = await adminService.getTransactionDetail(paramId(req));
  sendSuccess(res, data, "Transaction details");
}

export async function getTransactionsSummaryHandler(_req: Request, res: Response) {
  const data = await adminService.getTransactionsSummary();
  sendSuccess(res, data, "Transactions summary");
}
