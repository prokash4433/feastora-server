import { ObjectId, type Document, type Filter } from "mongodb";
import { db } from "../../config/database.js";
import { MENU_COURSES, SERVING_STYLES } from "./packages.validation.js";

export type PackageSort = "newest" | "price_asc" | "price_desc";
export type ServingStyle = (typeof SERVING_STYLES)[number];
export type MenuCourse = (typeof MENU_COURSES)[number];

/** Backend-driven list filters — every page control maps to one of these (CH-1). */
export interface ListPackagesFilters {
  q?: string;
  /** Category slugs (multi-select, as in the reference design). */
  categories?: string[];
  /** Serving style values (multi-select). */
  servingStyles?: ServingStyle[];
  /** When true, exclude unavailable packages (`isAvailable: false`). */
  availableOnly?: boolean;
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
  servingStyle?: ServingStyle;
  isAvailable: boolean;
  visibility: "visible" | "hidden";
  createdAt: string;
}

/** Manager/business block prepared for future dynamic manager assignment. */
export interface PackageManagerInfo {
  id: string;
  /** Left empty until dynamic manager assignment is enabled. */
  name: string;
  /** Left empty until dynamic manager assignment is enabled. */
  email: string;
  businessName: string;
  verified: boolean;
  experienceYears?: number;
  eventsServed?: number;
  rating?: number;
  location?: string;
  phone?: string;
}

/** Full detail payload returned by `GET /packages/:id` (FR-040, FR-041). */
export interface PackageDetail extends PackageListItem {
  about: string;
  images: string[];
  servingStyleDetail?: string;
  servingDuration?: string;
  leadTimeDays?: number;
  staffIncluded?: string;
  dietaryOptions?: string;
  setupCleanup?: string;
  cancellationPolicy?: string;
  additionalInfo?: string;
  menuItemCount: number;
  courseCount: number;
  manager: PackageManagerInfo;
}

/** One item stored in the separate `package_menu_items` MongoDB collection. */
export interface PackageMenuItem {
  id: string;
  packageId: string;
  name: string;
  description: string;
  course: MenuCourse;
  courseOrder: number;
  itemOrder: number;
  image?: string;
  tags: string[];
}

export interface CourseCount {
  name: MenuCourse;
  count: number;
}

/** Payload of `GET /packages/:id/menu-items`. */
export interface PackageMenuItemsResult {
  items: PackageMenuItem[];
  courses: CourseCount[];
  totalItems: number;
  totalCourses: number;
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

/** Serving style with its package count from MongoDB. */
export interface FacetServingStyle {
  value: ServingStyle;
  label: ServingStyle;
  count: number;
}

/** Aggregated catalogue facts for the filter sidebar (CH-3 style, server-side). */
export interface CatalogFacets {
  categories: FacetCategory[];
  servingStyles: FacetServingStyle[];
  priceRange: { min: number | null; max: number | null };
  total: number;
  availableCount: number;
}

interface PackageDoc extends Document {
  managerId: ObjectId;
  categoryId: ObjectId;
  name: string;
  description: string;
  about?: string;
  image?: string;
  images?: string[];
  pricePerPerson: number;
  currency: string;
  minGuestCount: number;
  servingStyle?: ServingStyle;
  servingStyleDetail?: string;
  servingDuration?: string;
  leadTimeDays?: number;
  staffIncluded?: string;
  dietaryOptions?: string;
  setupCleanup?: string;
  cancellationPolicy?: string;
  additionalInfo?: string;
  caterer?: {
    businessName?: string;
    verified?: boolean;
    experienceYears?: number;
    eventsServed?: number;
    rating?: number;
    location?: string;
    phone?: string;
  };
  isAvailable?: boolean;
  visibility?: string;
  createdAt?: Date;
  deletedAt?: Date | null;
}

interface CategoryDoc extends Document {
  name: string;
  slug: string;
  isActive?: boolean;
}

interface PackageMenuItemDoc extends Document {
  packageId: ObjectId;
  name: string;
  description: string;
  course: MenuCourse;
  courseOrder: number;
  itemOrder: number;
  image?: string;
  tags?: string[];
  createdAt?: Date;
}

interface SavedPackageDoc extends Document {
  userId: string;
  packageId: ObjectId;
  createdAt: Date;
}

const PACKAGES_COLLECTION = "packages";
const CATEGORIES_COLLECTION = "categories";
export const PACKAGE_MENU_ITEMS_COLLECTION = "package_menu_items";
export const SAVED_PACKAGES_COLLECTION = "saved_packages";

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

  if (filters.servingStyles?.length) {
    filter.servingStyle = { $in: filters.servingStyles };
  }

  if (filters.availableOnly) {
    // Match `true` as well as legacy documents created before `isAvailable` existed.
    filter.isAvailable = { $ne: false };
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
    ...(doc.servingStyle ? { servingStyle: doc.servingStyle } : {}),
    isAvailable: doc.isAvailable !== false,
    visibility: doc.visibility === "hidden" ? "hidden" : "visible",
    createdAt: (doc.createdAt ?? new Date(0)).toISOString(),
  };
}

function toMenuItem(doc: PackageMenuItemDoc): PackageMenuItem {
  return {
    id: doc._id.toString(),
    packageId: doc.packageId.toString(),
    name: doc.name,
    description: doc.description,
    course: doc.course,
    courseOrder: doc.courseOrder,
    itemOrder: doc.itemOrder,
    ...(doc.image ? { image: doc.image } : {}),
    tags: Array.isArray(doc.tags) ? doc.tags : [],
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

/** Raw package doc lookup for server-side booking creation and ownership checks. */
export async function findPackageDocById(id: string): Promise<PackageDoc | null> {
  return db
    .collection<PackageDoc>(PACKAGES_COLLECTION)
    .findOne({ _id: new ObjectId(id), ...publicScope() });
}

/** Full public package details including gallery, policies, and menu counts. */
export async function findById(id: string): Promise<PackageDetail | null> {
  const doc = await findPackageDocById(id);
  if (!doc) return null;

  const [category, menuCounts] = await Promise.all([
    db
      .collection<CategoryDoc>(CATEGORIES_COLLECTION)
      .findOne({ _id: doc.categoryId }),
    db
      .collection<PackageMenuItemDoc>(PACKAGE_MENU_ITEMS_COLLECTION)
      .aggregate<{ _id: MenuCourse; count: number }>([
        { $match: { packageId: doc._id } },
        { $group: { _id: "$course", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const menuItemCount = menuCounts.reduce((sum, entry) => sum + entry.count, 0);
  const courseCount = menuCounts.length;
  const images =
    Array.isArray(doc.images) && doc.images.length > 0
      ? doc.images
      : doc.image
        ? [doc.image]
        : [];

  return {
    ...toListItem(doc, category ?? undefined),
    about: doc.about ?? doc.description,
    images,
    ...(doc.servingStyleDetail ? { servingStyleDetail: doc.servingStyleDetail } : {}),
    ...(doc.servingDuration ? { servingDuration: doc.servingDuration } : {}),
    ...(typeof doc.leadTimeDays === "number" ? { leadTimeDays: doc.leadTimeDays } : {}),
    ...(doc.staffIncluded ? { staffIncluded: doc.staffIncluded } : {}),
    ...(doc.dietaryOptions ? { dietaryOptions: doc.dietaryOptions } : {}),
    ...(doc.setupCleanup ? { setupCleanup: doc.setupCleanup } : {}),
    ...(doc.cancellationPolicy ? { cancellationPolicy: doc.cancellationPolicy } : {}),
    ...(doc.additionalInfo ? { additionalInfo: doc.additionalInfo } : {}),
    menuItemCount,
    courseCount,
    manager: {
      id: doc.managerId.toString(),
      // Intentionally kept empty for future dynamic manager assignment.
      name: "",
      email: "",
      businessName: doc.caterer?.businessName ?? "",
      verified: Boolean(doc.caterer?.verified),
      ...(typeof doc.caterer?.experienceYears === "number"
        ? { experienceYears: doc.caterer.experienceYears }
        : {}),
      ...(typeof doc.caterer?.eventsServed === "number"
        ? { eventsServed: doc.caterer.eventsServed }
        : {}),
      ...(typeof doc.caterer?.rating === "number" ? { rating: doc.caterer.rating } : {}),
      ...(doc.caterer?.location ? { location: doc.caterer.location } : {}),
      ...(doc.caterer?.phone ? { phone: doc.caterer.phone } : {}),
    },
  };
}

/**
 * Query the dedicated `package_menu_items` collection for "Everything Your
 * Guests Will Be Served", supporting optional course and search filters.
 */
export async function findMenuItemsByPackageId(
  packageId: string,
  options: { course?: MenuCourse; q?: string } = {},
): Promise<PackageMenuItemsResult | null> {
  const pkg = await db
    .collection<PackageDoc>(PACKAGES_COLLECTION)
    .findOne({ _id: new ObjectId(packageId), ...publicScope() }, { projection: { _id: 1 } });
  if (!pkg) return null;

  const collection = db.collection<PackageMenuItemDoc>(PACKAGE_MENU_ITEMS_COLLECTION);
  const baseScope: Filter<PackageMenuItemDoc> = { packageId: pkg._id };
  const queryFilter: Filter<PackageMenuItemDoc> = { ...baseScope };

  if (options.course) {
    queryFilter.course = options.course;
  }

  if (options.q) {
    const pattern = { $regex: escapeRegex(options.q), $options: "i" };
    queryFilter.$or = [{ name: pattern }, { description: pattern }, { tags: pattern }];
  }

  const [docs, courseCounts] = await Promise.all([
    collection
      .find(queryFilter, { sort: { courseOrder: 1, itemOrder: 1, _id: 1 } })
      .toArray(),
    collection
      .aggregate<{ _id: MenuCourse; count: number }>([
        { $match: baseScope },
        { $group: { _id: "$course", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const countMap = new Map(courseCounts.map((entry) => [entry._id, entry.count]));
  const courses: CourseCount[] = MENU_COURSES.map((course) => ({
    name: course,
    count: countMap.get(course) ?? 0,
  })).filter((entry) => entry.count > 0);

  return {
    items: docs.map(toMenuItem),
    courses,
    totalItems: courses.reduce((sum, entry) => sum + entry.count, 0),
    totalCourses: courses.length,
  };
}

export async function isPackageSaved(
  userId: string,
  packageId: string,
): Promise<boolean> {
  const existing = await db
    .collection<SavedPackageDoc>(SAVED_PACKAGES_COLLECTION)
    .findOne(
      { userId, packageId: new ObjectId(packageId) },
      { projection: { _id: 1 } },
    );
  return existing !== null;
}

export async function savePackage(
  userId: string,
  packageId: string,
): Promise<{ saved: true } | null> {
  const pkg = await findPackageDocById(packageId);
  if (!pkg) return null;

  await db.collection<SavedPackageDoc>(SAVED_PACKAGES_COLLECTION).updateOne(
    { userId, packageId: pkg._id },
    {
      $setOnInsert: {
        userId,
        packageId: pkg._id,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
  return { saved: true };
}

export async function unsavePackage(
  userId: string,
  packageId: string,
): Promise<{ saved: false }> {
  await db
    .collection<SavedPackageDoc>(SAVED_PACKAGES_COLLECTION)
    .deleteOne({ userId, packageId: new ObjectId(packageId) });
  return { saved: false };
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

  const [counts, servingStyleCounts, bounds, total, availableCount, categories] =
    await Promise.all([
      collection
        .aggregate<{ _id: ObjectId; count: number }>([
          { $match: scope },
          { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        ])
        .toArray(),
      collection
        .aggregate<{ _id: string | null; count: number }>([
          { $match: scope },
          { $group: { _id: "$servingStyle", count: { $sum: 1 } } },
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
      collection.countDocuments({ ...scope, isAvailable: { $ne: false } }),
      db.collection<CategoryDoc>(CATEGORIES_COLLECTION).find({ isActive: true }).toArray(),
    ]);

  const countByCategory = new Map(
    counts.map((entry) => [entry._id.toString(), entry.count]),
  );
  const countByServingStyle = new Map(
    servingStyleCounts
      .filter((entry): entry is { _id: string; count: number } => Boolean(entry._id))
      .map((entry) => [entry._id, entry.count]),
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
    servingStyles: SERVING_STYLES.map((style) => ({
      value: style,
      label: style,
      count: countByServingStyle.get(style) ?? 0,
    })),
    priceRange: {
      min: bounds[0]?.min ?? null,
      max: bounds[0]?.max ?? null,
    },
    total,
    availableCount,
  };
}
