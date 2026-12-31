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
  isVegetarian?: boolean;
  isSpicy?: boolean;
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
    db.collection<CategoryDoc>(CATEGORIES_COLLECTION).findOne({ _id: doc.categoryId }),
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
    .findOne(
      { _id: new ObjectId(packageId), ...publicScope() },
      { projection: { _id: 1 } },
    );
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
    .findOne({ userId, packageId: new ObjectId(packageId) }, { projection: { _id: 1 } });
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
      db
        .collection<CategoryDoc>(CATEGORIES_COLLECTION)
        .find({ isActive: true })
        .toArray(),
    ]);

  const countByCategory = new Map(
    counts
      .filter((entry) => entry._id != null)
      .map((entry) => [entry._id.toString(), entry.count]),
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

export interface ManagerPackageRecord {
  id: string;
  managerId: string;
  title: string;
  description: string;
  category: string;
  servingStyle: string;
  pricePerGuest: number;
  minGuests: number;
  maxGuests: number;
  imageUrl: string | null;
  images: string[];
  menuItems: Array<{
    id: string;
    name: string;
    course: string;
    description?: string;
    image?: string;
    dietaryTags?: string[];
    isVegetarian?: boolean;
    isSpicy?: boolean;
  }>;
  cuisineTypes: string[];
  isAvailable: boolean;
  isActive: boolean;
  /** Free-form note shown on the package detail page. */
  additionalInfo: string;
  /**
   * `visible` while the package can be booked; `hidden` once it has been
   * archived because bookings reference it (FR-063).
   */
  visibility: "visible" | "hidden";
  createdAt: string;
  updatedAt: string;
}

function toManagerPackageRecord(
  doc: Document,
  categoryName?: string,
  menuItemsOverride?: ManagerPackageRecord["menuItems"],
): ManagerPackageRecord {
  const images = Array.isArray(doc.images)
    ? doc.images.filter((img): img is string => typeof img === "string")
    : [];
  const imageUrl = typeof doc.imageUrl === "string" ? doc.imageUrl : (images[0] ?? null);

  const menuItems = menuItemsOverride
    ? menuItemsOverride
    : Array.isArray(doc.menuItems)
      ? doc.menuItems.map((item: Record<string, unknown>, index: number) => ({
          id: typeof item.id === "string" && item.id ? item.id : `item-${index + 1}`,
          name: typeof item.name === "string" ? item.name : "",
          course: typeof item.course === "string" ? item.course : "Main Course",
          ...(typeof item.description === "string"
            ? { description: item.description }
            : {}),
          ...(typeof item.image === "string" && item.image ? { image: item.image } : {}),
          ...(Array.isArray(item.dietaryTags)
            ? {
                dietaryTags: item.dietaryTags.filter(
                  (t): t is string => typeof t === "string",
                ),
              }
            : {}),
          ...(typeof item.isVegetarian === "boolean"
            ? { isVegetarian: item.isVegetarian }
            : {}),
          ...(typeof item.isSpicy === "boolean" ? { isSpicy: item.isSpicy } : {}),
        }))
      : [];

  return {
    id: doc._id instanceof ObjectId ? doc._id.toString() : String(doc._id),
    // Seeded documents store managerId as ObjectId; manager-created ones as
    // a plain string — both must surface as the same string id.
    managerId:
      typeof doc.managerId === "string"
        ? doc.managerId
        : doc.managerId instanceof ObjectId
          ? doc.managerId.toString()
          : "",
    // Seeded documents use `name`, manager CRUD uses `title` — read either.
    title:
      typeof doc.title === "string" && doc.title
        ? doc.title
        : typeof doc.name === "string"
          ? doc.name
          : "",
    description: typeof doc.description === "string" ? doc.description : "",
    // Manager CRUD stores a free-form `category`; seeded documents only carry
    // `categoryId`, so callers may pass the resolved display name instead.
    category:
      typeof doc.category === "string" && doc.category
        ? doc.category
        : (categoryName ?? ""),
    servingStyle: typeof doc.servingStyle === "string" ? doc.servingStyle : "Buffet",
    pricePerGuest:
      typeof doc.pricePerGuest === "number"
        ? doc.pricePerGuest
        : typeof doc.pricePerPerson === "number"
          ? doc.pricePerPerson
          : typeof doc.basePrice === "number"
            ? doc.basePrice
            : 0,
    minGuests:
      typeof doc.minGuests === "number"
        ? doc.minGuests
        : typeof doc.minGuestCount === "number"
          ? doc.minGuestCount
          : 10,
    maxGuests: typeof doc.maxGuests === "number" ? doc.maxGuests : 500,
    imageUrl,
    images,
    menuItems,
    cuisineTypes: Array.isArray(doc.cuisineTypes)
      ? doc.cuisineTypes.filter((c): c is string => typeof c === "string")
      : [],
    isAvailable: doc.isAvailable !== false,
    isActive: doc.isActive !== false,
    additionalInfo: typeof doc.additionalInfo === "string" ? doc.additionalInfo : "",
    visibility: doc.visibility === "hidden" ? "hidden" : "visible",
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : new Date().toISOString(),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : new Date().toISOString(),
  };
}

/** Map of `categoryId` → display name for a batch of package documents. */
async function resolveCategoryNames(docs: Document[]): Promise<Map<string, string>> {
  const ids = [
    ...new Set(
      docs
        .map((doc) => String(doc.categoryId ?? ""))
        .filter((id) => ObjectId.isValid(id)),
    ),
  ];
  if (ids.length === 0) return new Map();

  const categories = await db
    .collection<CategoryDoc>(CATEGORIES_COLLECTION)
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
    .toArray();
  return new Map(categories.map((category) => [category._id.toString(), category.name]));
}

/**
 * Menu items of one package in the shape the manager edit form consumes.
 *
 * Seeded packages keep their menu ONLY in the dedicated
 * `package_menu_items` collection, while manager-created ones also embed a
 * copy on the package document — read the dedicated collection first and
 * fall back to the embedded array so neither shape loses its menu.
 */
async function loadManagerMenuItems(
  doc: Document,
): Promise<ManagerPackageRecord["menuItems"]> {
  const items = await db
    .collection<PackageMenuItemDoc>(PACKAGE_MENU_ITEMS_COLLECTION)
    .find({ packageId: doc._id })
    .sort({ courseOrder: 1, itemOrder: 1, _id: 1 })
    .toArray();

  if (items.length > 0) {
    return items.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      course: item.course,
      ...(typeof item.description === "string" ? { description: item.description } : {}),
      ...(item.image ? { image: item.image } : {}),
      ...(Array.isArray(item.tags) ? { dietaryTags: item.tags } : {}),
      ...(typeof item.isVegetarian === "boolean"
        ? { isVegetarian: item.isVegetarian }
        : {}),
      ...(typeof item.isSpicy === "boolean" ? { isSpicy: item.isSpicy } : {}),
    }));
  }
  return toManagerPackageRecord(doc).menuItems;
}

/**
 * One package for the manager edit form: the raw document (any visibility —
 * an archived package must stay editable) plus its resolved category name
 * and its full menu.
 */
export async function findManagerPackageById(
  id: string,
): Promise<ManagerPackageRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const doc = await db.collection("packages").findOne({ _id: new ObjectId(id) });
  if (!doc) return null;

  const [categoryNames, menuItems] = await Promise.all([
    resolveCategoryNames([doc]),
    loadManagerMenuItems(doc),
  ]);

  return toManagerPackageRecord(
    doc,
    categoryNames.get(String(doc.categoryId ?? "")),
    menuItems,
  );
}

export async function findManagerPackages(
  managerId: string,
  filters: {
    q?: string;
    category?: string;
    isActive?: boolean;
    page: number;
    limit: number;
  },
): Promise<{
  items: ManagerPackageRecord[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  // Seeded packages store managerId as ObjectId, manager-created ones as a
  // string — match BOTH forms or the list silently comes back empty.
  const query: Filter<Document> = {};
  if (ObjectId.isValid(managerId)) {
    query.managerId = { $in: [managerId, new ObjectId(managerId)] };
  } else {
    query.managerId = managerId;
  }

  const and: Filter<Document>[] = [];
  if (filters.q) {
    const pattern = { $regex: escapeRegex(filters.q), $options: "i" };
    and.push({
      $or: [
        { name: pattern },
        { title: pattern },
        { description: pattern },
        { category: pattern },
      ],
    });
  }
  if (filters.category) {
    // `category` arrives as a slug or a display name; seeded documents only
    // carry `categoryId`, so resolve it and match either representation.
    const categoryDoc = await db
      .collection(CATEGORIES_COLLECTION)
      .findOne(
        { $or: [{ slug: filters.category }, { name: filters.category }] },
        { projection: { _id: 1 } },
      );
    const or: Filter<Document>[] = [{ category: filters.category }];
    if (categoryDoc) or.push({ categoryId: categoryDoc._id });
    and.push({ $or: or });
  }
  if (and.length > 0) query.$and = and;
  if (typeof filters.isActive === "boolean") {
    query.isActive = filters.isActive;
  }

  const skip = (filters.page - 1) * filters.limit;
  const [docs, total] = await Promise.all([
    db
      .collection("packages")
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(filters.limit)
      .toArray(),
    db.collection("packages").countDocuments(query),
  ]);

  // Seeded documents carry only `categoryId` — resolve the display names so
  // the manager list can show a category tag like the create form does.
  const categoryNames = await resolveCategoryNames(docs);

  return {
    items: docs.map((doc) =>
      toManagerPackageRecord(doc, categoryNames.get(String(doc.categoryId ?? ""))),
    ),
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    },
  };
}

export async function findPackageRawById(id: string): Promise<Document | null> {
  if (!ObjectId.isValid(id)) return null;
  return db.collection("packages").findOne({ _id: new ObjectId(id) });
}

/**
 * Inline `menuItems[]` from a manager CRUD payload → documents for the
 * dedicated `package_menu_items` collection (the only place the public
 * menu endpoints read from), ordered by course then position.
 */
function buildMenuItemDocs(packageId: ObjectId, input: unknown): Document[] {
  if (!Array.isArray(input)) return [];
  const items = input as Array<Record<string, unknown>>;
  const docs: Document[] = [];
  MENU_COURSES.forEach((course, courseOrder) => {
    items
      .filter((item) => item.course === course)
      .forEach((item, itemOrder) => {
        docs.push({
          _id: new ObjectId(),
          packageId,
          name: typeof item.name === "string" ? item.name : "",
          description: typeof item.description === "string" ? item.description : "",
          course,
          courseOrder,
          itemOrder,
          image: typeof item.image === "string" ? item.image : null,
          tags: Array.isArray(item.dietaryTags)
            ? item.dietaryTags.filter((tag): tag is string => typeof tag === "string")
            : [],
          ...(typeof item.isVegetarian === "boolean"
            ? { isVegetarian: item.isVegetarian }
            : {}),
          ...(typeof item.isSpicy === "boolean" ? { isSpicy: item.isSpicy } : {}),
        });
      });
  });
  return docs;
}

/**
 * Resolve a category given its slug or display name (manager CRUD accepts
 * either). Returns `null` when no category matches.
 */
export async function findCategoryIdByNameOrSlug(
  category: string,
): Promise<ObjectId | null> {
  const doc = await db
    .collection(CATEGORIES_COLLECTION)
    .findOne(
      { $or: [{ slug: category }, { name: category }] },
      { projection: { _id: 1 } },
    );
  return doc ? (doc._id as ObjectId) : null;
}

/** Replace a package's menu items wholesale (create and update share this). */
async function replaceMenuItems(packageId: ObjectId, input: unknown): Promise<void> {
  const collection = db.collection(PACKAGE_MENU_ITEMS_COLLECTION);
  await collection.deleteMany({ packageId });
  const docs = buildMenuItemDocs(packageId, input);
  if (docs.length > 0) await collection.insertMany(docs);
}

/**
 * Insert a manager-created package in the SAME canonical shape the public
 * catalogue reads (`name`, `pricePerPerson`, `minGuestCount`, `visibility`,
 * `deletedAt`, `categoryId`) — otherwise a created package is invisible to
 * `/packages` and to every page built on it, while `/manager/packages` and
 * the public catalogue disagree about what exists.
 */
export async function createManagerPackage(
  managerId: string,
  input: Record<string, unknown>,
): Promise<ManagerPackageRecord> {
  const now = new Date();
  const images = Array.isArray(input.images)
    ? (input.images as string[])
    : typeof input.imageUrl === "string" && input.imageUrl
      ? [input.imageUrl]
      : [];
  const imageUrl =
    typeof input.imageUrl === "string" && input.imageUrl
      ? input.imageUrl
      : (images[0] ?? null);

  // `title` (manager CRUD) is stored as `name` too, which is what every
  // public read path and the booking snapshot use.
  const title = typeof input.title === "string" ? input.title : "";

  const doc = {
    ...input,
    name: title,
    managerId,
    categoryId: input.categoryId,
    pricePerPerson: typeof input.pricePerGuest === "number" ? input.pricePerGuest : 0,
    minGuestCount: typeof input.minGuests === "number" ? input.minGuests : 10,
    currency: "BDT",
    imageUrl,
    images,
    basePrice: input.pricePerGuest,
    visibility: "visible",
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const result = await db.collection("packages").insertOne(doc);
  await replaceMenuItems(result.insertedId, input.menuItems);
  return toManagerPackageRecord({ ...doc, _id: result.insertedId });
}

export async function updateManagerPackage(
  id: string,
  input: Record<string, unknown>,
): Promise<ManagerPackageRecord | null> {
  if (!ObjectId.isValid(id)) return null;

  const $set: Record<string, unknown> = { ...input, updatedAt: new Date() };
  // Keep the canonical public fields in lockstep with the manager-CRUD
  // aliases, otherwise an edit changes one view and not the other.
  if (typeof input.title === "string") {
    $set.name = input.title;
  }
  if (typeof input.pricePerGuest === "number") {
    $set.basePrice = input.pricePerGuest;
    $set.pricePerPerson = input.pricePerGuest;
  }
  if (typeof input.minGuests === "number") {
    $set.minGuestCount = input.minGuests;
  }
  if (Array.isArray(input.images) && input.imageUrl === undefined) {
    const first = (input.images as string[])[0] ?? null;
    $set.imageUrl = first;
    // The public card and gallery read `image` — keep it in lockstep so an
    // image edit is visible on /packages and on the manager list alike.
    $set.image = first;
  }

  const updated = await db
    .collection("packages")
    .findOneAndUpdate({ _id: new ObjectId(id) }, { $set }, { returnDocument: "after" });
  if (!updated) return null;

  // Mirror inline menuItems into the collection the public menu endpoints read.
  if (Array.isArray(input.menuItems)) {
    await replaceMenuItems(updated._id, input.menuItems);
  }
  return toManagerPackageRecord(updated);
}

/**
 * Booking-safe package deletion (FR-063).
 *
 * A package referenced by at least one booking is NEVER removed: bookings
 * only store a `packageId` pointer plus their own `packageSnapshot`, so the
 * document is archived instead (hidden from the public catalogue and from
 * `GET /packages/:id`, therefore also from new bookings) while every
 * historical booking keeps resolving to a real package.
 *
 * A package with no bookings is removed together with the child documents
 * that exist only to serve it (menu items, saves). Bookings are never
 * touched on either path.
 */
export async function deleteOrArchiveManagerPackage(
  id: string,
): Promise<{ deleted: boolean; archived: boolean; bookingCount: number }> {
  if (!ObjectId.isValid(id)) {
    return { deleted: false, archived: false, bookingCount: 0 };
  }

  // Bookings store packageId as an ObjectId (see createBooking) — counting
  // on the raw string always returned 0 and hard-deleted packages that had
  // live bookings (FR-063 requires a soft delete in that case).
  const packageObjectId = new ObjectId(id);
  const bookingsCount = await db
    .collection("bookings")
    .countDocuments({ packageId: { $in: [id, packageObjectId] } });

  if (bookingsCount > 0) {
    // Preserve historical booking records by archiving the package AND
    // hiding it from the public catalogue (visibility drives /packages).
    await db.collection("packages").updateOne(
      { _id: packageObjectId },
      {
        $set: {
          isActive: false,
          isAvailable: false,
          visibility: "hidden",
          deletedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    return { deleted: false, archived: true, bookingCount: bookingsCount };
  }

  const [result] = await Promise.all([
    db.collection("packages").deleteOne({ _id: packageObjectId }),
    db
      .collection(PACKAGE_MENU_ITEMS_COLLECTION)
      .deleteMany({ packageId: packageObjectId }),
    db.collection(SAVED_PACKAGES_COLLECTION).deleteMany({ packageId: packageObjectId }),
  ]);
  return { deleted: result.deletedCount === 1, archived: false, bookingCount: 0 };
}
