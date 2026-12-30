import type { RequestHandler } from "express";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { AppError } from "../../utils/app-error.js";
import {
  getCatalogFacets,
  getPackageById,
  getPackageMenuItems,
  getPackageSaveStatus,
  listPackages,
  savePackageForUser,
  unsavePackageForUser,
} from "./packages.service.js";
import {
  listPackagesQuerySchema,
  menuItemsQuerySchema,
  packageIdParamSchema,
} from "./packages.validation.js";

export const listPackagesHandler: RequestHandler = asyncHandler(async (req, res) => {
  const query = listPackagesQuerySchema.parse(req.query);
  const result = await listPackages(query);
  sendSuccess(res, result, "OK");
});

export const getPackageFacetsHandler: RequestHandler = asyncHandler(async (_req, res) => {
  const facets = await getCatalogFacets();
  sendSuccess(res, facets, "OK");
});

export const getPackageByIdHandler: RequestHandler = asyncHandler(async (req, res) => {
  const { id } = packageIdParamSchema.parse(req.params);
  const pkg = await getPackageById(id);
  sendSuccess(res, pkg, "OK");
});

export const getPackageMenuItemsHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    const { id } = packageIdParamSchema.parse(req.params);
    const query = menuItemsQuerySchema.parse(req.query);
    const result = await getPackageMenuItems(id, query);
    sendSuccess(res, result, "OK");
  },
);

export const getPackageSaveStatusHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const { id } = packageIdParamSchema.parse(req.params);
    const saved = await getPackageSaveStatus(req.user.id, id);
    sendSuccess(res, { saved }, "OK");
  },
);

export const savePackageHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const { id } = packageIdParamSchema.parse(req.params);
  const result = await savePackageForUser(req.user.id, id);
  sendSuccess(res, result, "Package saved");
});

export const unsavePackageHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const { id } = packageIdParamSchema.parse(req.params);
  const result = await unsavePackageForUser(req.user.id, id);
  sendSuccess(res, result, "Package removed from saved");
});

import {
  createPackageForManager,
  deletePackageForManager,
  getPackageForManager,
  listManagerPackages,
  updatePackageForManager,
} from "./packages.service.js";
import {
  createPackageSchema,
  managerPackagesQuerySchema,
  updatePackageSchema,
} from "./packages.validation.js";

export const listManagerPackagesHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const query = managerPackagesQuerySchema.parse(req.query);
    const result = await listManagerPackages(req.user.id, query);
    sendSuccess(res, result, "OK");
  },
);

export const createManagerPackageHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const input = createPackageSchema.parse(req.body);
    const pkg = await createPackageForManager(req.user.id, input);
    sendSuccess(res, pkg, "Package created successfully.", 201);
  },
);

export const updateManagerPackageHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const { id } = packageIdParamSchema.parse(req.params);
    const input = updatePackageSchema.parse(req.body);
    const pkg = await updatePackageForManager(req.user.id, req.user.role, id, input);
    sendSuccess(res, pkg, "Package updated successfully.");
  },
);

export const deleteManagerPackageHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const { id } = packageIdParamSchema.parse(req.params);
    const result = await deletePackageForManager(req.user.id, req.user.role, id);
    const message = result.archived
      ? `Package archived — ${result.bookingCount} existing booking${
          result.bookingCount === 1 ? "" : "s"
        } preserved.`
      : "Package deleted successfully.";
    sendSuccess(res, result, message);
  },
);

export const getManagerPackageByIdHandler: RequestHandler = asyncHandler(
  async (req, res) => {
    if (!req.user) throw AppError.unauthorized();
    const { id } = packageIdParamSchema.parse(req.params);
    const pkg = await getPackageForManager(req.user.id, req.user.role, id);
    sendSuccess(res, pkg, "OK");
  },
);
