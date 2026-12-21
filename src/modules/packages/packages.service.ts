import {
  findFacets,
  findPage,
  type CatalogFacets,
  type ListPackagesFilters,
  type PackageListItem,
  type PackageSort,
} from "./packages.repository.js";
import type { ListPackagesQuery } from "./packages.validation.js";

/**
 * Package browsing rules (FR-030–FR-034, CH-1).
 *
 * Defaults mirror the reference design: newest first, 9 rows per page —
 * exactly the 3×3 grid the mock shows ("Showing 10–18 of 30 packages").
 * Validation happens at the edge (`packages.validation.ts` parsed in the
 * controller); this layer only applies defaults and shapes the envelope.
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
