import { ObjectId, type Document, type Filter } from "mongodb";
import { db } from "../../config/database.js";
import { isPayableBookingStatus } from "../../config/payment.js";

const USERS = "user";
const PACKAGES = "packages";
const CATEGORIES = "categories";
const BOOKINGS = "bookings";
const PAYMENTS = "payments";

export type DateRange = "7d" | "30d" | "6m" | "12m";

function getStartDate(range: DateRange): Date {
  const now = new Date();
  const start = new Date(now);
  if (range === "7d") start.setDate(now.getDate() - 7);
  else if (range === "30d") start.setDate(now.getDate() - 30);
  else if (range === "6m") start.setMonth(now.getMonth() - 6);
  else start.setMonth(now.getMonth() - 12);
  return start;
}

function getPreviousStartDate(currentStart: Date): Date {
  const diff = Date.now() - currentStart.getTime();
  return new Date(currentStart.getTime() - diff);
}

function toObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ============================================================================
// Dashboard Overview & Analytics
// ============================================================================

export async function getDashboardStats(range: DateRange) {
  const startDate = getStartDate(range);
  const [
    totalCustomers,
    totalManagers,
    totalPackages,
    totalBookings,
    completedEvents,
    revenueAgg,
  ] = await Promise.all([
    db.collection(USERS).countDocuments({ role: "customer" }),
    db.collection(USERS).countDocuments({ role: "manager" }),
    db.collection(PACKAGES).countDocuments({}),
    db.collection(BOOKINGS).countDocuments({ createdAt: { $gte: startDate } }),
    db
      .collection(BOOKINGS)
      .countDocuments({ bookingStatus: "Completed", createdAt: { $gte: startDate } }),
    db
      .collection(PAYMENTS)
      .aggregate<{ total: number }>([
        { $match: { status: { $in: ["succeeded", "paid", "Successful", "Paid"] } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ["$amount", 0] } } } },
      ])
      .toArray(),
  ]);

  return {
    totalCustomers,
    totalManagers,
    totalPackages,
    totalBookings,
    completedEvents,
    totalRevenue: revenueAgg[0]?.total ?? 0,
  };
}

export type RevenueGranularity = "daily" | "weekly" | "monthly";

export async function getRevenueAnalytics(
  range: DateRange,
  granularity: RevenueGranularity = "monthly",
) {
  const startDate = getStartDate(range);
  const prevStartDate = getPreviousStartDate(startDate);

  const paymentCount = await db.collection(PAYMENTS).countDocuments({
    status: { $in: ["succeeded", "paid", "Successful", "Paid"] },
  });
  const useBookingsFallback = paymentCount === 0;
  const col = useBookingsFallback ? BOOKINGS : PAYMENTS;
  const matchStatus = useBookingsFallback
    ? { paymentStatus: { $in: ["Paid", "paid", "succeeded", "Successful"] } }
    : { status: { $in: ["succeeded", "paid", "Successful", "Paid"] } };
  const amountField = useBookingsFallback ? "$totalAmount" : "$amount";

  const groupId =
    granularity === "daily"
      ? { year: { $year: "$_dt" }, month: { $month: "$_dt" }, day: { $dayOfMonth: "$_dt" } }
      : granularity === "weekly"
        ? { year: { $isoWeekYear: "$_dt" }, week: { $isoWeek: "$_dt" } }
        : { year: { $year: "$_dt" }, month: { $month: "$_dt" } };

  const sortStage =
    granularity === "daily"
      ? { "_id.year": 1, "_id.month": 1, "_id.day": 1 }
      : granularity === "weekly"
        ? { "_id.year": 1, "_id.week": 1 }
        : { "_id.year": 1, "_id.month": 1 };

  const [grouped, currentPeriodAgg, previousPeriodAgg] = await Promise.all([
    db
      .collection(col)
      .aggregate<{
        _id: { year: number; month?: number; day?: number; week?: number };
        revenue: number;
        count: number;
      }>([
        { $addFields: { _dt: { $toDate: "$createdAt" } } },
        { $match: { ...matchStatus, _dt: { $gte: startDate } } },
        {
          $group: {
            _id: groupId,
            revenue: { $sum: { $ifNull: [amountField, 0] } },
            count: { $sum: 1 },
          },
        },
        { $sort: sortStage },
      ])
      .toArray(),
    db
      .collection(col)
      .aggregate<{ total: number }>([
        { $addFields: { _dt: { $toDate: "$createdAt" } } },
        { $match: { ...matchStatus, _dt: { $gte: startDate } } },
        { $group: { _id: null, total: { $sum: { $ifNull: [amountField, 0] } } } },
      ])
      .toArray(),
    db
      .collection(col)
      .aggregate<{ total: number }>([
        { $addFields: { _dt: { $toDate: "$createdAt" } } },
        { $match: { ...matchStatus, _dt: { $gte: prevStartDate, $lt: startDate } } },
        { $group: { _id: null, total: { $sum: { $ifNull: [amountField, 0] } } } },
      ])
      .toArray(),
  ]);

  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const series = grouped.map((m) => {
    const period =
      granularity === "daily"
        ? `${monthNames[((m._id.month ?? 1) - 1) % 12]} ${m._id.day ?? 1}`
        : granularity === "weekly"
          ? `W${m._id.week ?? 1} ${m._id.year}`
          : `${monthNames[((m._id.month ?? 1) - 1) % 12]} ${m._id.year}`;
    return {
      period,
      revenue: m.revenue,
      transactions: m.count,
    };
  });

  const currentTotal = currentPeriodAgg[0]?.total ?? 0;
  const previousTotal = previousPeriodAgg[0]?.total ?? 0;
  const growthPercent =
    previousTotal > 0
      ? Math.round(((currentTotal - previousTotal) / previousTotal) * 1000) / 10
      : currentTotal > 0
        ? 100
        : 0;

  return {
    series,
    currentPeriodRevenue: currentTotal,
    previousPeriodRevenue: previousTotal,
    growthPercent,
  };
}

export async function getBookingAnalytics(range: DateRange) {
  const startDate = getStartDate(range);

  const [monthly, statusDist] = await Promise.all([
    db
      .collection(BOOKINGS)
      .aggregate<{
        _id: { year: number; month: number };
        total: number;
        completed: number;
        pending: number;
        cancelled: number;
      }>([
        { $match: { createdAt: { $gte: startDate } } },
        {
          $group: {
            _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$bookingStatus", "Completed"] }, 1, 0] },
            },
            pending: { $sum: { $cond: [{ $eq: ["$bookingStatus", "Pending"] }, 1, 0] } },
            cancelled: {
              $sum: { $cond: [{ $eq: ["$bookingStatus", "Cancelled"] }, 1, 0] },
            },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
      ])
      .toArray(),
    db
      .collection(BOOKINGS)
      .aggregate<{ _id: string; count: number }>([
        { $match: { createdAt: { $gte: startDate } } },
        {
          $group: { _id: { $ifNull: ["$bookingStatus", "Pending"] }, count: { $sum: 1 } },
        },
      ])
      .toArray(),
  ]);

  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const series = monthly.map((m) => ({
    period: `${monthNames[(m._id.month - 1) % 12]} ${m._id.year}`,
    total: m.total,
    completed: m.completed,
    pending: m.pending,
    cancelled: m.cancelled,
  }));

  const totalDist = statusDist.reduce((acc, s) => acc + s.count, 0) || 1;
  const statusDistribution = statusDist.map((s) => ({
    status: s._id,
    count: s.count,
    percentage: Math.round((s.count / totalDist) * 1000) / 10,
  }));

  return { series, statusDistribution };
}

export async function getUserGrowthAnalytics(range: DateRange) {
  const startDate = getStartDate(range);

  const agg = await db
    .collection(USERS)
    .aggregate<{
      _id: { year: number; month: number };
      customers: number;
      managers: number;
    }>([
      { $match: { createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
          customers: { $sum: { $cond: [{ $eq: ["$role", "customer"] }, 1, 0] } },
          managers: { $sum: { $cond: [{ $eq: ["$role", "manager"] }, 1, 0] } },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ])
    .toArray();

  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return agg.map((m) => ({
    period: `${monthNames[(m._id.month - 1) % 12]} ${m._id.year}`,
    customers: m.customers,
    managers: m.managers,
  }));
}

export async function getRecentActivities() {
  const [recentCustomers, recentPackages, recentBookings, recentTransactions] =
    await Promise.all([
      db
        .collection(USERS)
        .find(
          { role: "customer" },
          { projection: { name: 1, email: 1, image: 1, createdAt: 1, status: 1 } },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      db
        .collection(PACKAGES)
        .find(
          {},
          { projection: { name: 1, category: 1, pricePerPerson: 1, image: 1, images: 1, createdAt: 1 } },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      db
        .collection(BOOKINGS)
        .find(
          {},
          {
            projection: {
              bookingRef: 1,
              customerName: 1,
              totalAmount: 1,
              bookingStatus: 1,
              "packageSnapshot.image": 1,
              createdAt: 1,
            },
          },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      db
        .collection(PAYMENTS)
        .find(
          { status: { $in: ["succeeded", "paid", "Successful", "Paid"] } },
          {
            projection: {
              amount: 1,
              paymentMethod: 1,
              status: 1,
              createdAt: 1,
              bookingId: 1,
            },
          },
        )
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

  return {
    recentCustomers: recentCustomers.map((u) => ({
      id: u._id.toString(),
      name: String(u.name ?? ""),
      email: String(u.email ?? ""),
      image: typeof u.image === "string" ? u.image : null,
      status: String(u.status ?? "active"),
      createdAt:
        u.createdAt instanceof Date
          ? u.createdAt.toISOString()
          : String(u.createdAt ?? ""),
    })),
    recentPackages: recentPackages.map((p) => ({
      id: p._id.toString(),
      name: String(p.name ?? ""),
      category: String(p.category ?? ""),
      pricePerPerson: Number(p.pricePerPerson ?? 0),
      image:
        Array.isArray(p.images) && typeof p.images[0] === "string"
          ? p.images[0]
          : typeof p.image === "string"
            ? p.image
            : null,
      createdAt:
        p.createdAt instanceof Date
          ? p.createdAt.toISOString()
          : String(p.createdAt ?? ""),
    })),
    recentBookings: recentBookings.map((b) => ({
      id: b._id.toString(),
      bookingRef: String(b.bookingRef ?? ""),
      customerName: String(b.customerName ?? ""),
      totalAmount: Number(b.totalAmount ?? 0),
      bookingStatus: String(b.bookingStatus ?? "Pending"),
      packageImage:
        typeof (b.packageSnapshot as Record<string, unknown> | undefined)?.image === "string"
          ? String((b.packageSnapshot as Record<string, unknown>).image)
          : null,
      createdAt:
        b.createdAt instanceof Date
          ? b.createdAt.toISOString()
          : String(b.createdAt ?? ""),
    })),
    recentTransactions: recentTransactions.map((t) => ({
      id: t._id.toString(),
      bookingId: t.bookingId ? String(t.bookingId) : "",
      amount: Number(t.amount ?? 0),
      paymentMethod: String(t.paymentMethod ?? "stripe"),
      status: String(t.status ?? "succeeded"),
      createdAt:
        t.createdAt instanceof Date
          ? t.createdAt.toISOString()
          : String(t.createdAt ?? ""),
    })),
  };
}

// ============================================================================
// Managers & Customers
// ============================================================================

export async function listUsersByRole(
  roleFilter: "manager" | "customer" | "all",
  opts: {
    page: number;
    limit: number;
    search: string;
    status: "all" | "active" | "suspended";
    role?: "all" | "customer" | "manager" | "admin";
    sortBy: string;
    sortOrder: "asc" | "desc";
  },
) {
  const filter: Filter<Document> = {};
  if (roleFilter !== "all") {
    filter.role = roleFilter;
  } else if (opts.role && opts.role !== "all") {
    filter.role = opts.role;
  }

  if (opts.status !== "all") {
    filter.status = opts.status;
  }

  if (opts.search) {
    const rx = new RegExp(escapeRegex(opts.search), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const sortField = ["name", "email", "createdAt", "status", "role"].includes(opts.sortBy)
    ? opts.sortBy
    : "createdAt";
  const sortDir = opts.sortOrder === "asc" ? 1 : -1;
  const skip = (opts.page - 1) * opts.limit;

  const [docs, total] = await Promise.all([
    db
      .collection(USERS)
      .find(filter)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(opts.limit)
      .toArray(),
    db.collection(USERS).countDocuments(filter),
  ]);

  const items = await Promise.all(
    docs.map(async (u) => {
      const idStr = u._id.toString();
      const [packageCount, bookingCount] = await Promise.all([
        u.role === "manager"
          ? db.collection(PACKAGES).countDocuments({ managerId: u._id })
          : 0,
        u.role === "manager"
          ? db.collection(BOOKINGS).countDocuments({ managerId: u._id })
          : db.collection(BOOKINGS).countDocuments({ customerId: idStr }),
      ]);

      return {
        id: idStr,
        name: String(u.name ?? ""),
        email: String(u.email ?? ""),
        image: typeof u.image === "string" ? u.image : null,
        phone: typeof u.phone === "string" ? u.phone : undefined,
        address: typeof u.address === "string" ? u.address : undefined,
        businessProfile: u.businessProfile ?? undefined,
        role: u.role === "manager" || u.role === "admin" ? u.role : "customer",
        status: u.status === "suspended" ? "suspended" : "active",
        packageCount,
        bookingCount,
        createdAt:
          u.createdAt instanceof Date
            ? u.createdAt.toISOString()
            : String(u.createdAt ?? ""),
      };
    }),
  );

  return {
    items,
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

export async function getUserDetailById(id: string) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const user = await db.collection(USERS).findOne({ _id: oid });
  if (!user) return null;

  const [packages, bookings] = await Promise.all([
    user.role === "manager"
      ? db
          .collection(PACKAGES)
          .find({ managerId: oid })
          .sort({ createdAt: -1 })
          .limit(20)
          .toArray()
      : [],
    user.role === "manager"
      ? db
          .collection(BOOKINGS)
          .find({ managerId: oid })
          .sort({ createdAt: -1 })
          .limit(20)
          .toArray()
      : db
          .collection(BOOKINGS)
          .find({ customerId: id })
          .sort({ createdAt: -1 })
          .limit(20)
          .toArray(),
  ]);

  return {
    id: user._id.toString(),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    image: typeof user.image === "string" ? user.image : null,
    phone: typeof user.phone === "string" ? user.phone : undefined,
    address: typeof user.address === "string" ? user.address : undefined,
    businessProfile: user.businessProfile ?? undefined,
    role: user.role === "manager" || user.role === "admin" ? user.role : "customer",
    status: user.status === "suspended" ? "suspended" : "active",
    createdAt:
      user.createdAt instanceof Date
        ? user.createdAt.toISOString()
        : String(user.createdAt ?? ""),
    packages: packages.map((p) => ({
      id: p._id.toString(),
      name: String(p.name ?? ""),
      category: String(p.category ?? ""),
      pricePerPerson: Number(p.pricePerPerson ?? 0),
      isActive: Boolean(p.isActive ?? true),
    })),
    bookings: bookings.map((b) => ({
      id: b._id.toString(),
      bookingRef: String(b.bookingRef ?? ""),
      eventDate: String(b.eventDate ?? ""),
      totalAmount: Number(b.totalAmount ?? 0),
      bookingStatus: String(b.bookingStatus ?? "Pending"),
      paymentStatus: String(b.paymentStatus ?? "Unpaid"),
    })),
  };
}

export async function createManagerRecord(data: {
  name: string;
  email: string;
  phone?: string;
  address?: string;
  businessProfile?: Record<string, unknown>;
}) {
  const existing = await db.collection(USERS).findOne({ email: data.email });
  if (existing) {
    return { conflict: true as const };
  }
  const now = new Date();
  const doc = {
    name: data.name,
    email: data.email,
    phone: data.phone ?? "",
    address: data.address ?? "",
    businessProfile: data.businessProfile ?? {},
    role: "manager",
    status: "active",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection(USERS).insertOne(doc);
  return { conflict: false as const, id: res.insertedId.toString(), ...doc };
}

export async function updateUserRecord(id: string, updates: Record<string, unknown>) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const res = await db
    .collection(USERS)
    .findOneAndUpdate(
      { _id: oid },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  return res;
}

export async function countActiveAdmins(): Promise<number> {
  return db
    .collection(USERS)
    .countDocuments({ role: "admin", status: { $ne: "suspended" } });
}

export async function deleteUserRecord(id: string) {
  const oid = toObjectId(id);
  if (!oid) return false;
  const res = await db.collection(USERS).deleteOne({ _id: oid });
  return res.deletedCount > 0;
}

// ============================================================================
// Packages
// ============================================================================

export async function listPackagesAdmin(opts: {
  page: number;
  limit: number;
  search: string;
  category: string;
  managerId: string;
  visibility: "all" | "visible" | "hidden";
  status: "all" | "active" | "inactive";
  sortBy: string;
  sortOrder: "asc" | "desc";
}) {
  const filter: Filter<Document> = {};
  if (opts.search) {
    filter.name = new RegExp(escapeRegex(opts.search), "i");
  }
  if (opts.category) {
    filter.category = opts.category;
  }
  if (opts.managerId) {
    const mOid = toObjectId(opts.managerId);
    if (mOid) filter.managerId = mOid;
  }
  if (opts.visibility === "visible") filter.isVisible = { $ne: false };
  if (opts.visibility === "hidden") filter.isVisible = false;
  if (opts.status === "active") filter.isActive = { $ne: false };
  if (opts.status === "inactive") filter.isActive = false;

  const sortField = ["name", "pricePerPerson", "createdAt"].includes(opts.sortBy)
    ? opts.sortBy
    : "createdAt";
  const sortDir = opts.sortOrder === "asc" ? 1 : -1;
  const skip = (opts.page - 1) * opts.limit;

  const [docs, total] = await Promise.all([
    db
      .collection(PACKAGES)
      .find(filter)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(opts.limit)
      .toArray(),
    db.collection(PACKAGES).countDocuments(filter),
  ]);

  const managerIds = [...new Set(docs.map((d) => d.managerId).filter(Boolean))];
  const managers = managerIds.length
    ? await db
        .collection(USERS)
        .find({ _id: { $in: managerIds } }, { projection: { name: 1, email: 1 } })
        .toArray()
    : [];
  const managerMap = new Map(
    managers.map((m) => [
      m._id.toString(),
      { name: String(m.name ?? ""), email: String(m.email ?? "") },
    ]),
  );

  return {
    items: docs.map((p) => {
      const mId = p.managerId ? p.managerId.toString() : "";
      const mgr = managerMap.get(mId);
      return {
        id: p._id.toString(),
        name: String(p.name ?? ""),
        description: String(p.description ?? ""),
        category: String(p.category ?? ""),
        pricePerPerson: Number(p.pricePerPerson ?? 0),
        minGuestCount: Number(p.minGuestCount ?? 1),
        images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
        menuItems: Array.isArray(p.menuItems) ? p.menuItems : [],
        managerId: mId,
        managerName: mgr?.name ?? "Unknown Manager",
        managerEmail: mgr?.email ?? "",
        isActive: p.isActive !== false,
        isVisible: p.isVisible !== false,
        createdAt:
          p.createdAt instanceof Date
            ? p.createdAt.toISOString()
            : String(p.createdAt ?? ""),
      };
    }),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

export async function getPackageByIdAdmin(id: string) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const p = await db.collection(PACKAGES).findOne({ _id: oid });
  if (!p) return null;
  const mgr = p.managerId
    ? await db
        .collection(USERS)
        .findOne({ _id: p.managerId }, { projection: { name: 1, email: 1 } })
    : null;
  return {
    id: p._id.toString(),
    name: String(p.name ?? ""),
    description: String(p.description ?? ""),
    category: String(p.category ?? ""),
    pricePerPerson: Number(p.pricePerPerson ?? 0),
    minGuestCount: Number(p.minGuestCount ?? 1),
    images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
    menuItems: Array.isArray(p.menuItems) ? p.menuItems : [],
    managerId: p.managerId ? p.managerId.toString() : "",
    managerName: mgr ? String(mgr.name ?? "") : "Unknown Manager",
    isActive: p.isActive !== false,
    isVisible: p.isVisible !== false,
    createdAt:
      p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt ?? ""),
  };
}

export async function updatePackageAdmin(id: string, updates: Record<string, unknown>) {
  const oid = toObjectId(id);
  if (!oid) return null;
  return db
    .collection(PACKAGES)
    .findOneAndUpdate(
      { _id: oid },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
}

// ============================================================================
// Categories
// ============================================================================

export async function listCategoriesAdmin(opts: {
  page: number;
  limit: number;
  search: string;
}) {
  const filter: Filter<Document> = {};
  if (opts.search) {
    filter.name = new RegExp(escapeRegex(opts.search), "i");
  }
  const skip = (opts.page - 1) * opts.limit;
  const [docs, total] = await Promise.all([
    db
      .collection(CATEGORIES)
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(opts.limit)
      .toArray(),
    db.collection(CATEGORIES).countDocuments(filter),
  ]);

  const items = await Promise.all(
    docs.map(async (c) => {
      const packageCount = await db
        .collection(PACKAGES)
        .countDocuments({ category: c.name });
      return {
        id: c._id.toString(),
        name: String(c.name ?? ""),
        slug: String(c.slug ?? slugify(String(c.name ?? ""))),
        description: String(c.description ?? ""),
        image: String(c.image ?? ""),
        isActive: c.isActive !== false,
        packageCount,
        createdAt:
          c.createdAt instanceof Date
            ? c.createdAt.toISOString()
            : String(c.createdAt ?? ""),
        updatedAt:
          c.updatedAt instanceof Date
            ? c.updatedAt.toISOString()
            : String(c.updatedAt ?? ""),
      };
    }),
  );

  return {
    items,
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

export async function createCategoryAdmin(data: {
  name: string;
  description: string;
  image: string;
  isActive: boolean;
}) {
  const existing = await db
    .collection(CATEGORIES)
    .findOne({ name: new RegExp(`^${escapeRegex(data.name)}$`, "i") });
  if (existing) return { conflict: true as const };

  const now = new Date();
  const doc = {
    name: data.name,
    slug: slugify(data.name),
    description: data.description,
    image: data.image,
    isActive: data.isActive,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection(CATEGORIES).insertOne(doc);
  return { conflict: false as const, id: res.insertedId.toString(), ...doc };
}

export async function getCategoryByIdAdmin(id: string) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const c = await db.collection(CATEGORIES).findOne({ _id: oid });
  if (!c) return null;
  const packageCount = await db.collection(PACKAGES).countDocuments({ category: c.name });
  return {
    id: c._id.toString(),
    name: String(c.name ?? ""),
    slug: String(c.slug ?? ""),
    description: String(c.description ?? ""),
    image: String(c.image ?? ""),
    isActive: c.isActive !== false,
    packageCount,
    createdAt:
      c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt ?? ""),
    updatedAt:
      c.updatedAt instanceof Date ? c.updatedAt.toISOString() : String(c.updatedAt ?? ""),
  };
}

export async function updateCategoryAdmin(id: string, updates: Record<string, unknown>) {
  const oid = toObjectId(id);
  if (!oid) return null;
  if (typeof updates.name === "string") {
    const dup = await db.collection(CATEGORIES).findOne({
      _id: { $ne: oid },
      name: new RegExp(`^${escapeRegex(updates.name)}$`, "i"),
    });
    if (dup) return { conflict: true as const };
    updates.slug = slugify(updates.name);
  }
  const res = await db
    .collection(CATEGORIES)
    .findOneAndUpdate(
      { _id: oid },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  return { conflict: false as const, doc: res };
}

export async function deleteCategoryAdmin(id: string) {
  const oid = toObjectId(id);
  if (!oid) return { notFound: true as const };
  const cat = await db.collection(CATEGORIES).findOne({ _id: oid });
  if (!cat) return { notFound: true as const };

  const associatedCount = await db
    .collection(PACKAGES)
    .countDocuments({ category: cat.name });
  if (associatedCount > 0) {
    return { hasPackages: true as const, associatedCount };
  }
  await db.collection(CATEGORIES).deleteOne({ _id: oid });
  return { deleted: true as const };
}

// ============================================================================
// Bookings
// ============================================================================

export async function listBookingsAdmin(opts: {
  page: number;
  limit: number;
  search: string;
  managerId: string;
  bookingStatus: string;
  paymentStatus: string;
  eventDate: string;
  reportedOnly: boolean;
  sortBy: string;
  sortOrder: "asc" | "desc";
}) {
  const filter: Filter<Document> = {};
  // Every clause below must AND-compose. Search and the reported-only toggle
  // both need `$or`, so each is pushed into `$and` instead of overwriting
  // `filter.$or` — the reported toggle used to silently discard the search.
  const and: Filter<Document>[] = [];

  if (opts.search) {
    const rx = new RegExp(escapeRegex(opts.search), "i");
    and.push({
      $or: [{ customerName: rx }, { customerEmail: rx }, { bookingRef: rx }],
    });
  }
  if (opts.managerId) {
    // An unknown id must match NOTHING. Skipping the clause instead would
    // quietly widen the result back to every booking on the platform.
    const mOid = toObjectId(opts.managerId);
    filter.managerId = mOid ?? { $in: [] };
  }
  if (opts.bookingStatus && opts.bookingStatus !== "all") {
    filter.bookingStatus = opts.bookingStatus;
  }
  if (opts.paymentStatus && opts.paymentStatus !== "all") {
    filter.paymentStatus = paymentStatusFilter(opts.paymentStatus);
  }
  if (opts.eventDate) {
    filter.eventDate = opts.eventDate;
  }
  if (opts.reportedOnly) {
    and.push({ $or: [{ reported: true }, { bookingStatus: "Flagged" }] });
  }
  if (and.length > 0) filter.$and = and;

  const sortField = ["createdAt", "eventDate", "totalAmount"].includes(opts.sortBy)
    ? opts.sortBy
    : "createdAt";
  const sortDir = opts.sortOrder === "asc" ? 1 : -1;
  const skip = (opts.page - 1) * opts.limit;

  const [docs, total] = await Promise.all([
    db
      .collection(BOOKINGS)
      .find(filter)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(opts.limit)
      .toArray(),
    db.collection(BOOKINGS).countDocuments(filter),
  ]);

  const managerIds = [...new Set(docs.map((d) => d.managerId).filter(Boolean))];
  const managers = managerIds.length
    ? await db
        .collection(USERS)
        .find({ _id: { $in: managerIds } }, { projection: { name: 1 } })
        .toArray()
    : [];
  const managerMap = new Map(
    managers.map((m) => [m._id.toString(), String(m.name ?? "")]),
  );

  return {
    items: docs.map((b) => ({
      id: b._id.toString(),
      bookingRef: String(b.bookingRef ?? ""),
      customerId: String(b.customerId ?? ""),
      customerName: String(b.customerName ?? ""),
      customerEmail: String(b.customerEmail ?? ""),
      managerId: b.managerId ? b.managerId.toString() : "",
      managerName: b.managerId
        ? (managerMap.get(b.managerId.toString()) ?? "Unknown Manager")
        : "Unknown Manager",
      packageName: String(
        (b.packageSnapshot as Record<string, unknown> | undefined)?.name ?? "Package",
      ),
      eventType: typeof b.eventType === "string" ? b.eventType : "",
      eventDate: String(b.eventDate ?? ""),
      eventLocation: String(b.eventLocation ?? ""),
      guestCount: Number(b.guestCount ?? 0),
      totalAmount: Number(b.totalAmount ?? 0),
      currency: typeof b.currency === "string" ? b.currency : "usd",
      paymentStatus: String(b.paymentStatus ?? "Unpaid"),
      bookingStatus: String(b.bookingStatus ?? "Pending"),
      // FR-085: a delivered event whose invoice is still open. Computed
      // server-side from the two stored fields — never sent by the client.
      awaitingPayment: isAwaitingPayment(b.bookingStatus, b.paymentStatus),
      reported: Boolean(b.reported ?? false),
      reportReason: typeof b.reportReason === "string" ? b.reportReason : undefined,
      rejectionReason:
        typeof b.rejectionReason === "string" ? b.rejectionReason : undefined,
      adminNotes: typeof b.adminNotes === "string" ? b.adminNotes : undefined,
      createdAt:
        b.createdAt instanceof Date
          ? b.createdAt.toISOString()
          : String(b.createdAt ?? ""),
    })),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

/**
 * Booking payment statuses are stored as `Unpaid | Paid | Failed | Refunded`
 * while the platform vocabulary (and the `payments` collection) is
 * `Pending | Paid | Failed | Refunded`. The admin filter offers the latter,
 * so `Pending` has to match both spellings — otherwise the filter would
 * silently return zero rows for every "Pending" selection.
 */
function paymentStatusFilter(value: string): string | { $in: string[] } {
  const normalised = value.trim();
  if (/^unpaid$/i.test(normalised) || /^pending$/i.test(normalised)) {
    return { $in: ["Unpaid", "Pending"] };
  }
  return normalised;
}

/**
 * FR-085 — "Awaiting Payment": the booking was accepted by the manager
 * (and may already be delivered) but no verified payment has flipped it to
 * Paid. Derived, never stored, so a stale flag can never disagree with the
 * two source fields. The payable states come from the same shared rule the
 * Stripe checkout gate uses (`PAYABLE_BOOKING_STATUSES`).
 */
export function isAwaitingPayment(
  bookingStatus: unknown,
  paymentStatus: unknown,
): boolean {
  return isPayableBookingStatus(bookingStatus) && paymentStatus !== "Paid";
}

export async function getBookingByIdAdmin(id: string) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const b = await db.collection(BOOKINGS).findOne({ _id: oid });
  if (!b) return null;
  const [mgr, transactions] = await Promise.all([
    b.managerId
      ? db
          .collection(USERS)
          .findOne({ _id: b.managerId }, { projection: { name: 1, email: 1 } })
      : Promise.resolve(null),
    // FR-075 — the complete payment trail for this booking, read from the
    // same `payments` collection the Stripe webhook writes to, so the admin
    // view can never disagree with the transaction ledger.
    db
      .collection(PAYMENTS)
      .find({ bookingId: b._id.toString() })
      .sort({ createdAt: -1 })
      .toArray(),
  ]);
  return {
    id: b._id.toString(),
    bookingRef: String(b.bookingRef ?? ""),
    customerId: String(b.customerId ?? ""),
    customerName: String(b.customerName ?? ""),
    customerEmail: String(b.customerEmail ?? ""),
    managerId: b.managerId ? b.managerId.toString() : "",
    managerName: mgr ? String(mgr.name ?? "") : "Unknown Manager",
    managerEmail: mgr ? String(mgr.email ?? "") : "",
    packageSnapshot: b.packageSnapshot ?? {},
    eventType: typeof b.eventType === "string" ? b.eventType : "",
    eventDate: String(b.eventDate ?? ""),
    eventLocation: String(b.eventLocation ?? ""),
    guestCount: Number(b.guestCount ?? 0),
    totalAmount: Number(b.totalAmount ?? 0),
    currency: typeof b.currency === "string" ? b.currency : "usd",
    paymentStatus: String(b.paymentStatus ?? "Unpaid"),
    bookingStatus: String(b.bookingStatus ?? "Pending"),
    awaitingPayment: isAwaitingPayment(b.bookingStatus, b.paymentStatus),
    specialInstructions:
      typeof b.specialInstructions === "string" ? b.specialInstructions : "",
    reported: Boolean(b.reported ?? false),
    reportReason: typeof b.reportReason === "string" ? b.reportReason : undefined,
    rejectionReason:
      typeof b.rejectionReason === "string" ? b.rejectionReason : undefined,
    adminNotes: typeof b.adminNotes === "string" ? b.adminNotes : undefined,
    transactions: transactions.map(mapTransactionDoc),
    createdAt:
      b.createdAt instanceof Date ? b.createdAt.toISOString() : String(b.createdAt ?? ""),
  };
}

export async function updateBookingStatusAdmin(
  id: string,
  bookingStatus: string,
  adminNotes?: string,
) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const setFields: Record<string, unknown> = { bookingStatus, updatedAt: new Date() };
  if (adminNotes !== undefined) setFields.adminNotes = adminNotes;
  return db
    .collection(BOOKINGS)
    .findOneAndUpdate({ _id: oid }, { $set: setFields }, { returnDocument: "after" });
}

// ============================================================================
// Transactions
// ============================================================================

export async function listTransactionsAdmin(opts: {
  page: number;
  limit: number;
  search: string;
  status: string;
  paymentMethod: string;
  dateFrom: string;
  dateTo: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
}) {
  const filter: Filter<Document> = {};
  if (opts.status && opts.status !== "all") {
    // The dashboard filter sends `succeeded` for a successful payment while
    // the collection stores the canonical `Paid` (see payments.repository).
    // Normalise both directions so the filter can never silently return 0 rows.
    const statusMap: Record<string, string> = {
      succeeded: "Paid",
      successful: "Paid",
      paid: "Paid",
      pending: "Pending",
      failed: "Failed",
      refunded: "Refunded",
    };
    filter.status = statusMap[opts.status.toLowerCase()] ?? opts.status;
  }
  if (opts.paymentMethod && opts.paymentMethod !== "all") {
    // Rows carry BOTH `provider` ("stripe") and `paymentMethod` ("card").
    // A direct field match (not `$or`) keeps this clause AND-compatible with
    // the search filter below, which owns `filter.$or`.
    if (opts.paymentMethod === "stripe") {
      filter.provider = "stripe";
    } else {
      filter.paymentMethod = opts.paymentMethod;
    }
  }
  if (opts.dateFrom || opts.dateTo) {
    const dateFilter: Record<string, Date> = {};
    if (opts.dateFrom) dateFilter.$gte = new Date(opts.dateFrom);
    if (opts.dateTo) dateFilter.$lte = new Date(opts.dateTo);
    filter.createdAt = dateFilter;
  }
  if (opts.search) {
    const rx = new RegExp(escapeRegex(opts.search), "i");
    filter.$or = [
      { transactionId: rx },
      { stripeSessionId: rx },
      { stripePaymentIntentId: rx },
      { customerName: rx },
      { customerEmail: rx },
      { managerName: rx },
      { packageTitle: rx },
      { bookingId: rx },
    ];
  }

  const sortField = ["createdAt", "amount", "status"].includes(opts.sortBy)
    ? opts.sortBy
    : "createdAt";
  const sortDir = opts.sortOrder === "asc" ? 1 : -1;
  const skip = (opts.page - 1) * opts.limit;

  const [docs, total] = await Promise.all([
    db
      .collection(PAYMENTS)
      .find(filter)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(opts.limit)
      .toArray(),
    db.collection(PAYMENTS).countDocuments(filter),
  ]);

  return {
    items: docs.map(mapTransactionDoc),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

/**
 * `payments` document → the admin transaction DTO. The stable app-level
 * transaction id (FR-083) leads; the Stripe ids remain available for
 * cross-checking in the Stripe dashboard. No secret ever appears here.
 */
function mapTransactionDoc(t: Document) {
  return {
    id: t._id.toString(),
    transactionId: String(t.transactionId ?? ""),
    bookingId: t.bookingId ? String(t.bookingId) : "",
    customerId: t.customerId ? String(t.customerId) : "",
    customerName: String(t.customerName ?? "Customer"),
    customerEmail: String(t.customerEmail ?? ""),
    managerId: t.managerId ? String(t.managerId) : "",
    managerName: String(t.managerName ?? "Manager"),
    packageTitle: String(t.packageTitle ?? ""),
    amount: Number(t.amount ?? 0),
    currency: String(t.currency ?? "USD"),
    paymentMethod: String(t.paymentMethod ?? "card"),
    provider: String(t.provider ?? "stripe"),
    status: String(t.status ?? "Pending"),
    stripeTransactionId: String(
      t.transactionId ?? t.stripePaymentIntentId ?? t.stripeSessionId ?? "",
    ),
    stripePaymentIntentId: String(t.stripePaymentIntentId ?? ""),
    paidAt: t.paidAt instanceof Date ? t.paidAt.toISOString() : "",
    createdAt:
      t.createdAt instanceof Date ? t.createdAt.toISOString() : String(t.createdAt ?? ""),
  };
}

export async function getTransactionByIdAdmin(id: string) {
  const oid = toObjectId(id);
  if (!oid) return null;
  const t = await db.collection(PAYMENTS).findOne({ _id: oid });
  if (!t) return null;
  return mapTransactionDoc(t);
}

export async function getTransactionsSummaryAdmin() {
  const [byStatus, completedPendingCount] = await Promise.all([
    db
      .collection(PAYMENTS)
      .aggregate<{ _id: string; totalAmount: number; count: number }>([
        {
          $group: {
            _id: { $toLower: { $ifNull: ["$status", "pending"] } },
            totalAmount: { $sum: { $ifNull: ["$amount", 0] } },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection(BOOKINGS)
      .countDocuments({ bookingStatus: "Completed", paymentStatus: { $ne: "Paid" } }),
  ]);

  const sumStatuses = (keys: string[]) =>
    byStatus
      .filter((s) => keys.includes(s._id))
      .reduce(
        (acc, s) => ({ totalAmount: acc.totalAmount + s.totalAmount, count: acc.count + s.count }),
        { totalAmount: 0, count: 0 },
      );

  const succeeded = sumStatuses(["succeeded", "paid", "successful"]);
  const pending = sumStatuses(["pending"]);
  const failed = sumStatuses(["failed"]);
  const refunded = sumStatuses(["refunded"]);

  return {
    totalRevenueReceived: succeeded.totalAmount,
    successfulCount: succeeded.count,
    pendingAmount: pending.totalAmount,
    pendingCount: pending.count,
    failedAmount: failed.totalAmount,
    failedCount: failed.count,
    refundedAmount: refunded.totalAmount,
    refundedCount: refunded.count,
    completedBookingsWithPendingPayments: completedPendingCount,
  };
}
