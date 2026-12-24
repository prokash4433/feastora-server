import { AppError } from "../../utils/app-error.js";
import {
  findById,
  findFacets,
  findMenuItemsByPackageId,
  findPage,
  isPackageSaved,
  savePackage,
  unsavePackage,
  type CatalogFacets,
  type ListPackagesFilters,
  type MenuCourse,
  type PackageDetail,
  type PackageListItem,
  type PackageMenuItemsResult,
  type PackageSort,
} from "./packages.repository.js";
import type { ListPackagesQuery } from "./packages.validation.js";

/**
 * Package browsing rules (FR-030–FR-041, CH-1).
 *
 * Defaults mirror the reference design: newest first, 9 rows per page —
 * exactly the 3×3 grid the mock shows ("Showing 10–18 of 30 packages").
 */

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 9;
const DEFAULT_SORT: PackageSort = "newest";

/** Paginated list payload — `data` of the uniform envelope (api-documentation §1.4). */
export interface PackageListResult {
  items: PackageListItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/** Run one backend-driven query for the All Packages page (CH-1). */
export async function listPackages(query: ListPackagesQuery): Promise<PackageListResult> {
  const page = query.page ?? DEFAULT_PAGE;
  const limit = query.limit ?? DEFAULT_LIMIT;

  const filters: ListPackagesFilters = {
    ...(query.q ? { q: query.q } : {}),
    ...(query.category?.length ? { categories: query.category } : {}),
    ...(query.servingStyle?.length ? { servingStyles: query.servingStyle } : {}),
    ...(query.availableOnly !== undefined ? { availableOnly: query.availableOnly } : {}),
    ...(query.minPrice !== undefined ? { minPrice: query.minPrice } : {}),
    ...(query.maxPrice !== undefined ? { maxPrice: query.maxPrice } : {}),
    sort: query.sort ?? DEFAULT_SORT,
    page,
    limit,
  };

  const { items, total } = await findPage(filters);

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/** Category counts + price bounds for the filter sidebar (FR-032, FR-034). */
export function getCatalogFacets(): Promise<CatalogFacets> {
  return findFacets();
}

/** Full public package detail (FR-040, FR-041). */
export async function getPackageById(id: string): Promise<PackageDetail> {
  const pkg = await findById(id);
  if (!pkg) {
    throw AppError.notFound("Catering package not found");
  }
  return pkg;
}

/** Separate menu items collection for "Everything Your Guests Will Be Served". */
export async function getPackageMenuItems(
  packageId: string,
  options: { course?: MenuCourse; q?: string } = {},
): Promise<PackageMenuItemsResult> {
  const result = await findMenuItemsByPackageId(packageId, options);
  if (!result) {
    throw AppError.notFound("Catering package not found");
  }
  return result;
}

export function getPackageSaveStatus(
  userId: string,
  packageId: string,
): Promise<boolean> {
  return isPackageSaved(userId, packageId);
}

export async function savePackageForUser(
  userId: string,
  packageId: string,
): Promise<{ saved: true }> {
  const result = await savePackage(userId, packageId);
  if (!result) {
    throw AppError.notFound("Catering package not found");
  }
  return result;
}

export function unsavePackageForUser(
  userId: string,
  packageId: string,
): Promise<{ saved: false }> {
  return unsavePackage(userId, packageId);
}


import { ObjectId } from "mongodb";
import {
  createManagerPackage,
  deleteOrArchiveManagerPackage,
  findCategoryIdByNameOrSlug,
  findManagerPackages,
  findPackageRawById,
  updateManagerPackage,
  type ManagerPackageRecord,
} from "./packages.repository.js";
import type {
  CreatePackageInput,
  ManagerPackagesQuery,
  UpdatePackageInput,
} from "./packages.validation.js";

export async function listManagerPackages(
  managerId: string,
  query: ManagerPackagesQuery,
) {
  return findManagerPackages(managerId, query);
}

/**
 * Ownership comparisons must not depend on how `managerId` was stored:
 * seeded documents hold an ObjectId, manager-created ones a string.
 */
function isOwner(managerId: string, rawOwnerId: unknown): boolean {
  return (
    typeof rawOwnerId === "string"
      ? rawOwnerId
      : rawOwnerId instanceof ObjectId
        ? rawOwnerId.toString()
        : ""
  ) === managerId;
}

export async function createPackageForManager(
  managerId: string,
  input: CreatePackageInput,
): Promise<ManagerPackageRecord> {
  if (input.maxGuests < input.minGuests) {
    throw AppError.badRequest(
      "Maximum guests must be greater than or equal to minimum guests.",
      "INVALID_GUEST_RANGE",
    );
  }
  // The public catalogue joins categories by ObjectId — resolve the provided
  // slug/name so the created package is a first-class catalogue document.
  const categoryId = await findCategoryIdByNameOrSlug(input.category);
  if (!categoryId) {
    throw AppError.badRequest(
      `Category "${input.category}" does not exist.`,
      "CATEGORY_NOT_FOUND",
    );
  }
  return createManagerPackage(managerId, { ...input, categoryId });
}

export async function updatePackageForManager(
  managerId: string,
  role: string,
  packageId: string,
  input: UpdatePackageInput,
): Promise<ManagerPackageRecord> {
  const existing = await findPackageRawById(packageId);
  if (!existing) {
    throw AppError.notFound("Package not found.", "PACKAGE_NOT_FOUND");
  }
  if (role !== "admin" && !isOwner(managerId, existing.managerId)) {
    throw AppError.forbidden("You do not own this package.");
  }

  const minGuests =
    typeof input.minGuests === "number"
      ? input.minGuests
      : typeof existing.minGuests === "number"
        ? existing.minGuests
        : 10;
  const maxGuests =
    typeof input.maxGuests === "number"
      ? input.maxGuests
      : typeof existing.maxGuests === "number"
        ? existing.maxGuests
        : 500;
  if (maxGuests < minGuests) {
    throw AppError.badRequest(
      "Maximum guests must be greater than or equal to minimum guests.",
      "INVALID_GUEST_RANGE",
    );
  }

  const patch: Record<string, unknown> = { ...input };
  if (typeof input.category === "string") {
    const categoryId = await findCategoryIdByNameOrSlug(input.category);
    if (!categoryId) {
      throw AppError.badRequest(
        `Category "${input.category}" does not exist.`,
        "CATEGORY_NOT_FOUND",
      );
    }
    patch.categoryId = categoryId;
  }

  const updated = await updateManagerPackage(packageId, patch);
  if (!updated) {
    throw AppError.notFound("Package not found.", "PACKAGE_NOT_FOUND");
  }
  return updated;
}

export async function deletePackageForManager(
  managerId: string,
  role: string,
  packageId: string,
): Promise<{ deleted: boolean; archived: boolean }> {
  const existing = await findPackageRawById(packageId);
  if (!existing) {
    throw AppError.notFound("Package not found.", "PACKAGE_NOT_FOUND");
  }
  if (role !== "admin" && !isOwner(managerId, existing.managerId)) {
    throw AppError.forbidden("You do not own this package.");
  }
  return deleteOrArchiveManagerPackage(packageId);
}
