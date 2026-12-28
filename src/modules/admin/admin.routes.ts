import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requirePermission, requireRole } from "../../middlewares/authorize.js";
import * as ctrl from "./admin.controller.js";

export const adminRouter: Router = Router();

// All admin routes require authentication + admin role
adminRouter.use("/admin", requireAuth, requireRole("admin"));

// Dashboard Overview
adminRouter.get("/admin/dashboard/stats", ctrl.getStatsHandler);
adminRouter.get("/admin/dashboard/revenue", ctrl.getRevenueHandler);
adminRouter.get("/admin/dashboard/bookings", ctrl.getBookingsAnalyticsHandler);
adminRouter.get("/admin/dashboard/user-growth", ctrl.getUserGrowthHandler);
adminRouter.get("/admin/dashboard/activities", ctrl.getActivitiesHandler);

// Managers
adminRouter.get("/admin/managers", ctrl.listManagersHandler);
adminRouter.post("/admin/managers", ctrl.createManagerHandler);
adminRouter.get("/admin/managers/:id", ctrl.getManagerHandler);
adminRouter.patch("/admin/managers/:id", ctrl.updateManagerHandler);
adminRouter.patch("/admin/managers/:id/status", ctrl.updateManagerStatusHandler);
adminRouter.delete("/admin/managers/:id", ctrl.deleteManagerHandler);

// Customers
adminRouter.get("/admin/customers", ctrl.listCustomersHandler);
adminRouter.get("/admin/customers/:id", ctrl.getCustomerHandler);
adminRouter.patch("/admin/customers/:id", ctrl.updateCustomerHandler);
adminRouter.patch("/admin/customers/:id/role", ctrl.changeCustomerRoleHandler);
adminRouter.patch("/admin/customers/:id/status", ctrl.updateCustomerStatusHandler);
adminRouter.delete("/admin/customers/:id", ctrl.deleteCustomerHandler);

// Packages
adminRouter.get("/admin/packages", ctrl.listPackagesHandler);
adminRouter.get("/admin/packages/:id", ctrl.getPackageHandler);
adminRouter.patch("/admin/packages/:id", ctrl.updatePackageHandler);
adminRouter.patch("/admin/packages/:id/visibility", ctrl.updatePackageVisibilityHandler);
adminRouter.delete("/admin/packages/:id", ctrl.deletePackageHandler);

// Categories
adminRouter.get("/admin/categories", ctrl.listCategoriesHandler);
adminRouter.post("/admin/categories", ctrl.createCategoryHandler);
adminRouter.get("/admin/categories/:id", ctrl.getCategoryHandler);
adminRouter.patch("/admin/categories/:id", ctrl.updateCategoryHandler);
adminRouter.patch("/admin/categories/:id/status", ctrl.updateCategoryStatusHandler);
adminRouter.delete("/admin/categories/:id", ctrl.deleteCategoryHandler);

// Bookings — platform-wide (FR-075). The router-level gate below already
// refuses customers and managers; the capability gate on the mutating route
// is the deny-by-default RBAC layer (auth/rbac.ts) that stops a future
// route reshuffle from handing booking writes to the wrong role.
adminRouter.get("/admin/bookings/reported", ctrl.listReportedBookingsHandler);
adminRouter.get("/admin/bookings", ctrl.listBookingsHandler);
adminRouter.get("/admin/bookings/:id", ctrl.getBookingHandler);
adminRouter.patch(
  "/admin/bookings/:id/status",
  requirePermission("booking:manage:all"),
  ctrl.updateBookingStatusHandler,
);

// Transactions
adminRouter.get("/admin/transactions/summary", ctrl.getTransactionsSummaryHandler);
adminRouter.get("/admin/transactions", ctrl.listTransactionsHandler);
adminRouter.get("/admin/transactions/:id", ctrl.getTransactionHandler);
