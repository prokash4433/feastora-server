import { AppError } from "../../utils/app-error.js";
import { deletePackageForManager } from "../packages/packages.service.js";
import * as repo from "./admin.repository.js";

// ============================================================================
// Dashboard
// ============================================================================

export const getDashboardStats = (range: repo.DateRange) => repo.getDashboardStats(range);
export const getRevenueAnalytics = (
  range: repo.DateRange,
  granularity: repo.RevenueGranularity = "monthly",
) => repo.getRevenueAnalytics(range, granularity);
export const getBookingAnalytics = (range: repo.DateRange) =>
  repo.getBookingAnalytics(range);
export const getUserGrowthAnalytics = (range: repo.DateRange) =>
  repo.getUserGrowthAnalytics(range);
export const getRecentActivities = () => repo.getRecentActivities();

// ============================================================================
// Managers
// ============================================================================

export const listManagers = (opts: Parameters<typeof repo.listUsersByRole>[1]) =>
  repo.listUsersByRole("manager", opts);

export async function getManagerDetail(id: string) {
  const user = await repo.getUserDetailById(id);
  if (!user) throw new AppError(404, "NOT_FOUND", "Manager not found");
  return user;
}

export async function createManager(
  data: Parameters<typeof repo.createManagerRecord>[0],
) {
  const res = await repo.createManagerRecord(data);
  if (res.conflict) {
    throw new AppError(409, "EMAIL_EXISTS", "A user with this email already exists");
  }
  return res;
}

export async function updateManager(id: string, updates: Record<string, unknown>) {
  const updated = await repo.updateUserRecord(id, updates);
  if (!updated) throw new AppError(404, "NOT_FOUND", "Manager not found");
  return updated;
}

export async function updateManagerStatus(id: string, status: "active" | "suspended") {
  const updated = await repo.updateUserRecord(id, { status });
  if (!updated) throw new AppError(404, "NOT_FOUND", "Manager not found");
  return updated;
}

export async function deleteManager(id: string) {
  const detail = await repo.getUserDetailById(id);
  if (!detail) throw new AppError(404, "NOT_FOUND", "Manager not found");
  if (detail.role === "admin") {
    throw new AppError(403, "FORBIDDEN", "Cannot delete an admin from manager endpoint");
  }
  await repo.deleteUserRecord(id);
  return { deleted: true, id };
}

// ============================================================================
// Customers
// ============================================================================

export const listCustomers = (opts: Parameters<typeof repo.listUsersByRole>[1]) =>
  repo.listUsersByRole("all", opts);

export async function getCustomerDetail(id: string) {
  const user = await repo.getUserDetailById(id);
  if (!user) throw new AppError(404, "NOT_FOUND", "Customer not found");
  return user;
}

export async function updateCustomer(id: string, updates: Record<string, unknown>) {
  const updated = await repo.updateUserRecord(id, updates);
  if (!updated) throw new AppError(404, "NOT_FOUND", "Customer not found");
  return updated;
}

export async function changeCustomerRole(
  id: string,
  role: "customer" | "manager" | "admin",
  actorId: string,
) {
  const target = await repo.getUserDetailById(id);
  if (!target) throw new AppError(404, "NOT_FOUND", "User not found");

  if (target.role === "admin" && role !== "admin") {
    const activeAdmins = await repo.countActiveAdmins();
    if (activeAdmins <= 1) {
      throw new AppError(
        409,
        "LAST_ADMIN_GUARD",
        "Cannot demote the last active admin account",
      );
    }
    if (target.id === actorId) {
      throw new AppError(
        409,
        "SELF_DEMOTION_GUARD",
        "Cannot demote your own admin account",
      );
    }
  }

  const updated = await repo.updateUserRecord(id, { role });
  return updated;
}

export async function updateCustomerStatus(
  id: string,
  status: "active" | "suspended",
  actorId: string,
) {
  const target = await repo.getUserDetailById(id);
  if (!target) throw new AppError(404, "NOT_FOUND", "User not found");

  if (target.role === "admin" && status === "suspended") {
    const activeAdmins = await repo.countActiveAdmins();
    if (activeAdmins <= 1) {
      throw new AppError(
        409,
        "LAST_ADMIN_GUARD",
        "Cannot suspend the last active admin account",
      );
    }
    if (target.id === actorId) {
      throw new AppError(
        409,
        "SELF_SUSPEND_GUARD",
        "Cannot suspend your own admin account",
      );
    }
  }

  return repo.updateUserRecord(id, { status });
}

export async function deleteCustomer(id: string, actorId: string) {
  const target = await repo.getUserDetailById(id);
  if (!target) throw new AppError(404, "NOT_FOUND", "User not found");

  if (target.role === "admin") {
    const activeAdmins = await repo.countActiveAdmins();
    if (activeAdmins <= 1) {
      throw new AppError(
        409,
        "LAST_ADMIN_GUARD",
        "Cannot delete the last active admin account",
      );
    }
    if (target.id === actorId) {
      throw new AppError(
        409,
        "SELF_DELETE_GUARD",
        "Cannot delete your own admin account",
      );
    }
  }

  await repo.deleteUserRecord(id);
  return { deleted: true, id };
}

// ============================================================================
// Packages
// ============================================================================

export const listPackages = (opts: Parameters<typeof repo.listPackagesAdmin>[0]) =>
  repo.listPackagesAdmin(opts);

export async function getPackageDetail(id: string) {
  const pkg = await repo.getPackageByIdAdmin(id);
  if (!pkg) throw new AppError(404, "NOT_FOUND", "Package not found");
  return pkg;
}

export async function updatePackage(id: string, updates: Record<string, unknown>) {
  const updated = await repo.updatePackageAdmin(id, updates);
  if (!updated) throw new AppError(404, "NOT_FOUND", "Package not found");
  return updated;
}

export async function deletePackage(id: string, actorId = "") {
  // Booking-safe deletion (FR-063): shared with the manager delete path, so
  // a package referenced by bookings is archived — never removed — and its
  // historical bookings keep resolving to a real package. The actor is the
  // signed-in admin, which the ownership gate always accepts.
  const result = await deletePackageForManager(actorId, "admin", id);
  return { ...result, id };
}

// ============================================================================
// Categories
// ============================================================================

export const listCategories = (opts: Parameters<typeof repo.listCategoriesAdmin>[0]) =>
  repo.listCategoriesAdmin(opts);

export async function createCategory(
  data: Parameters<typeof repo.createCategoryAdmin>[0],
) {
  const res = await repo.createCategoryAdmin(data);
  if (res.conflict) {
    throw new AppError(
      409,
      "CATEGORY_EXISTS",
      "A category with this name already exists",
    );
  }
  return res;
}

export async function getCategoryDetail(id: string) {
  const cat = await repo.getCategoryByIdAdmin(id);
  if (!cat) throw new AppError(404, "NOT_FOUND", "Category not found");
  return cat;
}

export async function updateCategory(id: string, updates: Record<string, unknown>) {
  const res = await repo.updateCategoryAdmin(id, updates);
  if (!res) throw new AppError(404, "NOT_FOUND", "Category not found");
  if ("conflict" in res && res.conflict) {
    throw new AppError(
      409,
      "CATEGORY_EXISTS",
      "A category with this name already exists",
    );
  }
  if (!res.doc) throw new AppError(404, "NOT_FOUND", "Category not found");
  return res.doc;
}

export async function deleteCategory(id: string) {
  const res = await repo.deleteCategoryAdmin(id);
  if ("notFound" in res) throw new AppError(404, "NOT_FOUND", "Category not found");
  if ("hasPackages" in res) {
    throw new AppError(
      409,
      "CATEGORY_IN_USE",
      `Cannot delete category with ${res.associatedCount} associated package(s). Deactivate it instead.`,
    );
  }
  return { deleted: true, id };
}

// ============================================================================
// Bookings
// ============================================================================

export const listBookings = (opts: Parameters<typeof repo.listBookingsAdmin>[0]) =>
  repo.listBookingsAdmin(opts);

export async function getBookingDetail(id: string) {
  const booking = await repo.getBookingByIdAdmin(id);
  if (!booking) throw new AppError(404, "NOT_FOUND", "Booking not found");
  return booking;
}

export async function updateBookingStatus(
  id: string,
  bookingStatus: string,
  adminNotes?: string,
) {
  const updated = await repo.updateBookingStatusAdmin(id, bookingStatus, adminNotes);
  if (!updated) throw new AppError(404, "NOT_FOUND", "Booking not found");
  return updated;
}

// ============================================================================
// Transactions
// ============================================================================

export const listTransactions = (
  opts: Parameters<typeof repo.listTransactionsAdmin>[0],
) => repo.listTransactionsAdmin(opts);

export async function getTransactionDetail(id: string) {
  const tx = await repo.getTransactionByIdAdmin(id);
  if (!tx) throw new AppError(404, "NOT_FOUND", "Transaction not found");
  return tx;
}

export const getTransactionsSummary = () => repo.getTransactionsSummaryAdmin();
