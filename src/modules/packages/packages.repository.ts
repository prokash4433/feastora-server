import { ObjectId, type Document, type Filter } from "mongodb";
import { db } from "../../config/database.js";

/**
 * Data access for the `packages` and `categories` collections
 * (database-design.md §2.2–2.3).
 *
 * Requirements: FR-030–FR-034, CH-1
 * Implemented: Stage 3 public browsing — the queries the All Packages page
 * needs. Manager/admin CRUD lands with its stage (FR-061–FR-063, FR-073).
 *
 * The repository is the only layer that touches the database: every public
 * query is scoped to `visibility: "visible"` and excludes soft-deleted
 * documents, so hidden or removed packages can never leak through the list
 * (FR-073, database-design.md deletion safety).
 */

/** Sort modes the public list supports (FR-033, api-documentation §1.4). */
export type PackageSort = "newest" | "price_asc" | "price_desc";

/** Backend-driven list filters — every page control maps to one of these (CH-1). */
export interface ListPackagesFilters {
  q?: string;
  /** Category slugs (multi-select, as in the reference design). */
  categories?: string[];
  minPrice?: number;
  maxPrice?: number;
  sort: PackageSort;
  page: number;
  limit: number;
}

/** Category reference embedded on each list row (FR-030 card tag). */
export interface CategoryRef {
  id: string;
  name: string;
  slug: string;
}

/** One row of the public package list (FR-030 — menu items stay on the detail route). */
export interface PackageListItem {
  id: string;
  managerId: string;
  categoryId: string;
  category: CategoryRef;
  name: string;
  description: string;
  image?: string;
  pricePerPerson: number;
  currency: string;
  minGuestCount: number;
  visibility: "visible" | "hidden";
  createdAt: string;
}

/** Page of items plus the unfiltered-by-page total (api-documentation §1.4). */
export interface PageResult {
  items: PackageListItem[];
  total: number;
}

/** Category with its package count — the filter sidebar of the reference design. */
export interface FacetCategory extends CategoryRef {
  count: number;
}

/** Aggregated catalogue facts for the filter sidebar (CH-3 style, server-side). */
export interface CatalogFacets {
  categories: FacetCategory[];
  priceRange: { min: number | null; max: number | null };
  total: number;
}

interface PackageDoc extends Document {
  managerId: ObjectId;
  categoryId: ObjectId;
  name: string;
  description: string;
  image?: string;
  pricePerPerson: number;
  currency: string;
  minGuestCount: number;
  visibility?: string;
  createdAt?: Date;
  deletedAt?: Date | null;
}

interface CategoryDoc extends Document {
  name: string;
  slug: string;
  isActive?: boolean;
}

const PACKAGES_COLLECTION = "packages";
const CATEGORIES_COLLECTION = "categories";

/** Public list scope: visible and never soft-deleted (FR-073, FR-063). */
function publicScope(): Filter<PackageDoc> {
  return { visibility: "visible", deletedAt: null };
}

/** Regex-escape user input so `q` is a literal substring search, not a pattern. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Translate validated query params into a Mongo filter (CH-1). */
async function buildFilter(filters: ListPackagesFilters): Promise<Filter<PackageDoc>> {
  const filter = publicScope();

  if (filters.q) {
    filter.name = { $regex: escapeRegex(filters.q), $options: "i" };
  }

  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    filter.pricePerPerson = {
      ...(filters.minPrice !== undefined ? { $gte: filters.minPrice } : {}),
      ...(filters.maxPrice !== undefined ? { $lte: filters.maxPrice } : {}),
    };
  }

  if (filters.categories?.length) {
    const categoryDocs = await db
      .collection<CategoryDoc>(CATEGORIES_COLLECTION)
      .find({ slug: { $in: filters.categories } }, { projection: { _id: 1 } })
      .toArray();
    // Unknown slugs match nothing — a stale bookmarked URL just lists 0 rows.
    filter.categoryId = { $in: categoryDocs.map((doc) => doc._id) };
  }

  return filter;
}

/** Mongo sort for each public mode; `_id` tiebreak keeps pagination stable (CH-1). */
function buildSort(sort: PackageSort): Record<string, 1 | -1> {
  switch (sort) {
    case "price_asc":
      return { pricePerPerson: 1, _id: 1 };
    case "price_desc":
      return { pricePerPerson: -1, _id: -1 };
    case "newest":
    default:
      return { createdAt: -1, _id: -1 };
  }
}

function toListItem(doc: PackageDoc, category?: CategoryDoc): PackageListItem {
  return {
    id: doc._id.toString(),
    managerId: doc.managerId.toString(),
    categoryId: doc.categoryId.toString(),
    category: category
      ? { id: category._id.toString(), name: category.name, slug: category.slug }
      : { id: doc.categoryId.toString(), name: "Uncategorized", slug: "" },
    name: doc.name,
    description: doc.description,
    ...(doc.image ? { image: doc.image } : {}),
    pricePerPerson: doc.pricePerPerson,
    currency: doc.currency,
    minGuestCount: doc.minGuestCount,
    visibility: doc.visibility === "hidden" ? "hidden" : "visible",
    createdAt: (doc.createdAt ?? new Date(0)).toISOString(),
  };
}

/**
 * One page of the public catalogue: backend-driven search, category and
 * price filters, price sorting and pagination in a single query pair
 * (FR-031–FR-033, CH-1 — never client-side filtering).
 */
export async function findPage(filters: ListPackagesFilters): Promise<PageResult> {
  const filter = await buildFilter(filters);
  const collection = db.collection<PackageDoc>(PACKAGES_COLLECTION);

  const [docs, total] = await Promise.all([
    collection
      .find(filter, {
        sort: buildSort(filters.sort),
        skip: (filters.page - 1) * filters.limit,
        limit: filters.limit,
      })
      .toArray(),
    collection.countDocuments(filter),
  ]);

  // One extra query resolves the category names shown on each card.
  const categoryIds = [...new Set(docs.map((doc) => doc.categoryId.toString()))];
  const categories = categoryIds.length
    ? await db
        .collection<CategoryDoc>(CATEGORIES_COLLECTION)
        .find({ _id: { $in: categoryIds.map((id) => new ObjectId(id)) } })
        .toArray()
    : [];
  const byId = new Map(categories.map((category) => [category._id.toString(), category]));

  return {
    items: docs.map((doc) => toListItem(doc, byId.get(doc.categoryId.toString()))),
    total,
  };
}

/**
 * Aggregated sidebar data: active categories with package counts plus the
 * overall price bounds and package total (FR-032, FR-034). Computed on the
 * backend from the full catalogue so the counts never depend on the page
 * being displayed.
 */
export async function findFacets(): Promise<CatalogFacets> {
  const collection = db.collection<PackageDoc>(PACKAGES_COLLECTION);
  const scope = publicScope();

  const [counts, bounds, total, categories] = await Promise.all([
    collection
      .aggregate<{ _id: ObjectId; count: number }>([
        { $match: scope },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      ])
      .toArray(),
    collection
      .aggregate<{ min: number | null; max: number | null }>([
        { $match: scope },
        {
          $group: {
            _id: null,
            min: { $min: "$pricePerPerson" },
            max: { $max: "$pricePerPerson" },
          },
        },
      ])
      .toArray(),
    collection.countDocuments(scope),
    db.collection<CategoryDoc>(CATEGORIES_COLLECTION).find({ isActive: true }).toArray(),
  ]);

  const countByCategory = new Map(
    counts.map((entry) => [entry._id.toString(), entry.count]),
  );

  return {
    categories: categories
      .map((category) => ({
        id: category._id.toString(),
        name: category.name,
        slug: category.slug,
        count: countByCategory.get(category._id.toString()) ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    priceRange: {
      min: bounds[0]?.min ?? null,
      max: bounds[0]?.max ?? null,
    },
    total,
  };
}
