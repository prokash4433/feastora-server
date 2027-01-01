/**
 * MongoDB data access for the CaterPro Assistant (FR-092) — the ONLY place
 * the AI module reads the catalogue, and the reason the assistant can never
 * invent a package, price or menu item: everything it is allowed to say
 * about the catalogue is loaded here, per request, from the same collections
 * the public `/packages` endpoints read.
 *
 * Availability rules are identical to `packages.repository.ts`:
 *  - `visibility: "visible"` and `deletedAt: null` (never expose unpublished
 *    or archived packages — FR-063/FR-073),
 *  - `isAvailable: { $ne: false }` (legacy documents without the flag count
 *    as available, exactly like `availableOnly` on the public list).
 *
 * Reads only — the assistant never writes to MongoDB.
 */
import { ObjectId, type Document, type Filter } from "mongodb";
import { db } from "../../config/database.js";
import { PACKAGE_MENU_ITEMS_COLLECTION } from "../packages/packages.repository.js";

/** One menu item as it appears in the prompt's FACTS block. */
export interface GroundingMenuItem {
  name: string;
  course: string;
  description?: string;
}

/** A bookable package as it appears in the prompt's FACTS block. */
export interface GroundingPackage {
  id: string;
  name: string;
  description: string;
  category: { name: string; slug: string };
  image?: string;
  pricePerPerson: number;
  currency: string;
  minGuestCount: number;
  servingStyle?: string;
  additionalInfo?: string;
  isAvailable: boolean;
  createdAt: string;
  menuItems: GroundingMenuItem[];
}

/** Retrieval hints derived from the conversation (never displayed facts). */
export interface GroundingFilters {
  /** Catering category slugs the customer asked for. */
  categorySlugs?: string[];
  /** Highest per-person price the stated budget allows. */
  maxPricePerPerson?: number;
  /** Food-preference keywords (`chicken`, `desserts`, …). */
  keywords?: string[];
  /** Hard cap on returned packages (prompt size bound). */
  limit?: number;
}

interface PackageDoc extends Document {
  name: string;
  description: string;
  categoryId: ObjectId;
  image?: string;
  pricePerPerson: number;
  currency: string;
  minGuestCount: number;
  servingStyle?: string;
  additionalInfo?: string;
  isAvailable?: boolean;
  createdAt?: Date;
  /** Legacy embedded menu (manager CRUD also mirrors to the menu collection). */
  menuItems?: Array<{ name?: unknown; course?: unknown; description?: unknown }>;
}

interface CategoryDoc extends Document {
  name: string;
  slug: string;
}

interface MenuDoc extends Document {
  packageId: ObjectId;
  name: string;
  description: string;
  course: string;
  courseOrder: number;
  itemOrder: number;
  tags?: string[];
}

const PACKAGES_COLLECTION = "packages";
const CATEGORIES_COLLECTION = "categories";

/** Same shape as `packages.repository#publicScope` + the availability flag. */
function bookableScope(): Filter<PackageDoc> {
  return { visibility: "visible", deletedAt: null, isAvailable: { $ne: false } };
}

/** Regex-escape so customer words are matched literally, never as patterns. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Menu items per package injected into the prompt (token budget). */
const MAX_MENU_ITEMS_PER_PACKAGE = 12;

const PACKAGE_PROJECTION = {
  name: 1,
  description: 1,
  categoryId: 1,
  image: 1,
  pricePerPerson: 1,
  currency: 1,
  minGuestCount: 1,
  servingStyle: 1,
  additionalInfo: 1,
  isAvailable: 1,
  createdAt: 1,
  menuItems: 1,
} as const;

/** Resolve requested slugs to real categories; unknown slugs are dropped. */
async function resolveCategoryIds(
  slugs: readonly string[] | undefined,
): Promise<ObjectId[] | null> {
  if (!slugs || slugs.length === 0) return null;
  const docs = await db
    .collection<CategoryDoc>(CATEGORIES_COLLECTION)
    .find({ slug: { $in: [...new Set(slugs)] } }, { projection: { _id: 1 } })
    .toArray();
  // No slug matched at all → ignore the category hint instead of returning
  // an empty result set (a category rename must not blind the assistant).
  return docs.length > 0 ? docs.map((doc) => doc._id) : null;
}

/** Category slug → display name for the FACTS block. */
async function loadCategoryMap(
  ids: readonly ObjectId[],
): Promise<Map<string, { name: string; slug: string }>> {
  if (ids.length === 0) return new Map();
  const docs = await db
    .collection<CategoryDoc>(CATEGORIES_COLLECTION)
    .find({ _id: { $in: [...ids] } })
    .toArray();
  return new Map(
    docs.map((doc) => [doc._id.toString(), { name: doc.name, slug: doc.slug }]),
  );
}

/**
 * Packages whose MENU mentions a preference word — food hints like
 * "chicken" usually live on menu items, not in the package title.
 */
async function findPackageIdsByMenuKeyword(
  keywords: readonly string[],
): Promise<ObjectId[]> {
  const pattern = keywords.map(escapeRegex).join("|");
  if (!pattern) return [];
  const docs = await db
    .collection<MenuDoc>(PACKAGE_MENU_ITEMS_COLLECTION)
    .find(
      {
        $or: [
          { name: { $regex: pattern, $options: "i" } },
          { tags: { $regex: pattern, $options: "i" } },
        ],
      },
      { projection: { packageId: 1 } },
    )
    .limit(200)
    .toArray();
  return [...new Set(docs.map((doc) => doc.packageId))];
}

function toGroundingPackage(
  doc: PackageDoc,
  category: { name: string; slug: string } | undefined,
  menuItems: GroundingMenuItem[],
): GroundingPackage {
  return {
    id: doc._id.toString(),
    name: doc.name,
    description: doc.description ?? "",
    category: category ?? { name: "Uncategorized", slug: "" },
    ...(doc.image ? { image: doc.image } : {}),
    pricePerPerson: doc.pricePerPerson,
    currency: doc.currency ?? "BDT",
    minGuestCount: doc.minGuestCount,
    ...(doc.servingStyle ? { servingStyle: doc.servingStyle } : {}),
    ...(doc.additionalInfo ? { additionalInfo: doc.additionalInfo } : {}),
    isAvailable: doc.isAvailable !== false,
    createdAt: (doc.createdAt ?? new Date(0)).toISOString(),
    menuItems,
  };
}

/**
 * Load menu items for many packages in a single query (the assistant must
 * not issue one query per package inside a chat request). Falls back to the
 * legacy embedded `menuItems[]` when the dedicated collection has nothing —
 * the same fallback `packages.repository` uses for the manager edit form.
 */
async function loadMenuItems(
  docs: PackageDoc[],
): Promise<Map<string, GroundingMenuItem[]>> {
  const byPackage = new Map<string, GroundingMenuItem[]>();
  if (docs.length === 0) return byPackage;

  const ids = docs.map((doc) => doc._id);
  const menuDocs = await db
    .collection<MenuDoc>(PACKAGE_MENU_ITEMS_COLLECTION)
    .find({ packageId: { $in: ids } })
    .sort({ courseOrder: 1, itemOrder: 1, _id: 1 })
    .toArray();

  for (const item of menuDocs) {
    const key = item.packageId.toString();
    const list = byPackage.get(key) ?? [];
    if (list.length < MAX_MENU_ITEMS_PER_PACKAGE) {
      list.push({
        name: item.name,
        course: item.course,
        ...(item.description ? { description: item.description } : {}),
      });
    }
    byPackage.set(key, list);
  }

  // Legacy/embedded fallback for packages the menu collection does not know.
  for (const doc of docs) {
    const key = doc._id.toString();
    if (byPackage.has(key) || !Array.isArray(doc.menuItems)) continue;
    const embedded: GroundingMenuItem[] = [];
    for (const raw of doc.menuItems) {
      if (embedded.length >= MAX_MENU_ITEMS_PER_PACKAGE) break;
      if (typeof raw?.name !== "string" || !raw.name) continue;
      embedded.push({
        name: raw.name,
        course: typeof raw.course === "string" ? raw.course : "Main Course",
        ...(typeof raw.description === "string" && raw.description
          ? { description: raw.description }
          : {}),
      });
    }
    if (embedded.length > 0) byPackage.set(key, embedded);
  }

  return byPackage;
}

/**
 * Candidate packages for the prompt, most relevant first.
 *
 * Retrieval runs as a cascade of narrowing filters and stops as soon as
 * `limit` packages are collected, so a customer with a clear brief pays for
 * one or two queries while a vague one still gets a useful shortlist:
 *
 *   1. category + budget + food keyword   (exact match)
 *   2. category + budget
 *   3. budget + food keyword (any category)
 *   4. category + food keyword (any budget)
 *   5. category (any budget)
 *   6. budget (any category)
 *
 * Every tier keeps the bookable scope, so an unavailable, hidden or archived
 * package can never enter the prompt — let alone be recommended.
 */
export async function findBookablePackages(
  filters: GroundingFilters,
): Promise<GroundingPackage[]> {
  const limit = Math.min(Math.max(filters.limit ?? 12, 1), 24);
  const categoryIds = await resolveCategoryIds(filters.categorySlugs);
  const keywords = (filters.keywords ?? []).map((word) => word.trim()).filter(Boolean);
  const menuMatchIds =
    keywords.length > 0 ? await findPackageIdsByMenuKeyword(keywords) : [];

  const categoryClause: Filter<PackageDoc> = categoryIds
    ? { categoryId: { $in: categoryIds } }
    : {};
  const priceClause: Filter<PackageDoc> =
    filters.maxPricePerPerson !== undefined && filters.maxPricePerPerson > 0
      ? { pricePerPerson: { $lte: filters.maxPricePerPerson } }
      : {};
  const keywordClause: Filter<PackageDoc> | null =
    keywords.length > 0
      ? {
          $or: [
            { name: { $regex: keywords.map(escapeRegex).join("|"), $options: "i" } },
            {
              description: { $regex: keywords.map(escapeRegex).join("|"), $options: "i" },
            },
            ...(menuMatchIds.length > 0 ? [{ _id: { $in: menuMatchIds } }] : []),
          ],
        }
      : null;

  const sort: Record<string, 1 | -1> =
    filters.maxPricePerPerson !== undefined
      ? { pricePerPerson: 1, _id: 1 }
      : { createdAt: -1, _id: -1 };

  const tiers: Filter<PackageDoc>[] = [
    { ...categoryClause, ...priceClause, ...(keywordClause ?? {}) },
    { ...categoryClause, ...priceClause },
    ...(keywordClause ? [{ ...priceClause, ...keywordClause }] : []),
    ...(keywordClause ? [{ ...categoryClause, ...keywordClause }] : []),
    { ...categoryClause },
    { ...priceClause },
  ];

  const collection = db.collection<PackageDoc>(PACKAGES_COLLECTION);
  const seen = new Set<string>();
  const docs: PackageDoc[] = [];

  for (const tier of tiers) {
    if (docs.length >= limit) break;
    const tierDocs = await collection
      .find({ ...bookableScope(), ...tier }, { projection: PACKAGE_PROJECTION, sort })
      .limit(limit)
      .toArray();
    for (const doc of tierDocs) {
      const id = doc._id.toString();
      if (seen.has(id)) continue;
      seen.add(id);
      docs.push(doc);
      if (docs.length >= limit) break;
    }
  }

  if (docs.length === 0) return [];

  const [categoryMap, menuMap] = await Promise.all([
    loadCategoryMap(docs.map((doc) => doc.categoryId)),
    loadMenuItems(docs),
  ]);

  return docs.map((doc) =>
    toGroundingPackage(
      doc,
      categoryMap.get(doc.categoryId.toString()),
      menuMap.get(doc._id.toString()) ?? [],
    ),
  );
}

/**
 * ONE bookable package by id — used when the customer opens the assistant
 * from a package page (`context.packageId`) so it can answer "what's
 * included?" about the package on screen. Returns `null` for unknown,
 * hidden, archived or unavailable packages, so a stale link can never pull
 * an unpublished package into the conversation.
 */
export async function findBookablePackageById(
  id: string,
): Promise<GroundingPackage | null> {
  if (!ObjectId.isValid(id)) return null;
  const doc = await db
    .collection<PackageDoc>(PACKAGES_COLLECTION)
    .findOne(
      { _id: new ObjectId(id), ...bookableScope() },
      { projection: PACKAGE_PROJECTION },
    );
  if (!doc) return null;

  const [categoryMap, menuMap] = await Promise.all([
    loadCategoryMap([doc.categoryId]),
    loadMenuItems([doc]),
  ]);

  return toGroundingPackage(
    doc,
    categoryMap.get(doc.categoryId.toString()),
    menuMap.get(doc._id.toString()) ?? [],
  );
}

export interface CategorySummary {
  name: string;
  slug: string;
  /** Bookable packages in this category right now. */
  packageCount: number;
}

/**
 * Live category list with bookable package counts — lets the assistant
 * answer "what categories do you have?" without hardcoding the seed data.
 */
export async function findCategorySummaries(): Promise<CategorySummary[]> {
  const [counts, categories] = await Promise.all([
    db
      .collection<PackageDoc>(PACKAGES_COLLECTION)
      .aggregate<{ _id: ObjectId; count: number }>([
        { $match: bookableScope() },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      ])
      .toArray(),
    db.collection<CategoryDoc>(CATEGORIES_COLLECTION).find({}).toArray(),
  ]);

  const countById = new Map(
    counts
      .filter((entry) => entry._id != null)
      .map((entry) => [entry._id.toString(), entry.count]),
  );
  return categories
    .map((category) => ({
      name: category.name,
      slug: category.slug,
      packageCount: countById.get(category._id.toString()) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
