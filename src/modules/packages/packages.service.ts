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

import { ObjectId, type Document } from "mongodb";
import {
  createManagerPackage,
  deleteOrArchiveManagerPackage,
  findCategoryIdByNameOrSlug,
  findManagerPackageById,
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
 * seeded documents hold an ObjectId, manager-created ones a string, and the
 * authenticated id always arrives as the Better Auth `sub` string. Both sides
 * are normalised to a trimmed string (with ObjectId equality as a fallback)
 * so `ObjectId("6b…")` and `"6b…"` are recognised as the same account.
 */
function isOwner(managerId: string, rawOwnerId: unknown): boolean {
  const expected = typeof managerId === "string" ? managerId.trim() : "";
  if (!expected) return false;

  const owner =
    typeof rawOwnerId === "string"
      ? rawOwnerId.trim()
      : rawOwnerId instanceof ObjectId
        ? rawOwnerId.toString()
        : "";
  if (!owner) return false;
  if (owner === expected) return true;

  // Same id written in a different but equivalent form (e.g. an ObjectId
  // stored with different casing) — compare as ObjectIds when possible.
  return (
    ObjectId.isValid(owner) &&
    ObjectId.isValid(expected) &&
    new ObjectId(owner).equals(new ObjectId(expected))
  );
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

/**
 * Shared gate for every manager write (and the manager-scoped read):
 * the package must exist AND belong to the caller — an admin may manage any
 * package, a manager only their own (FR-061/FR-063, doc §4).
 */
async function assertCanManagePackage(
  managerId: string,
  role: string,
  packageId: string,
): Promise<Document> {
  const existing = await findPackageRawById(packageId);
  if (!existing) {
    throw AppError.notFound("Package not found.", "PACKAGE_NOT_FOUND");
  }
  if (role !== "admin" && !isOwner(managerId, existing.managerId)) {
    throw AppError.forbidden("You do not own this package.");
  }
  return existing;
}

/** Manager-scoped package read for the edit form (archived ones included). */
export async function getPackageForManager(
  managerId: string,
  role: string,
  packageId: string,
): Promise<ManagerPackageRecord> {
  await assertCanManagePackage(managerId, role, packageId);
  const record = await findManagerPackageById(packageId);
  if (!record) {
    throw AppError.notFound("Package not found.", "PACKAGE_NOT_FOUND");
  }
  return record;
}

export async function updatePackageForManager(
  managerId: string,
  role: string,
  packageId: string,
  input: UpdatePackageInput,
): Promise<ManagerPackageRecord> {
  const existing = await assertCanManagePackage(managerId, role, packageId);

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
): Promise<{ deleted: boolean; archived: boolean; bookingCount: number }> {
  await assertCanManagePackage(managerId, role, packageId);
  return deleteOrArchiveManagerPackage(packageId);
}
