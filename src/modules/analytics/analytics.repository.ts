import { ObjectId } from "mongodb";
import { db } from "../../config/database.js";
import type { ManagerAnalyticsQuery } from "./analytics.validation.js";

const BOOKINGS_COLLECTION = "bookings";
const PACKAGES_COLLECTION = "packages";
const USERS_COLLECTION = "user";

export interface ManagerDashboardStats {
  totalBookings: number;
  pendingRequests: number;
  confirmedEvents: number;
  completedEvents: number;
  rejectedBookings: number;
  cancelledBookings: number;
  totalRevenue: number;
  pendingPaymentsCount: number;
  pendingPaymentsAmount: number;
  totalPackages: number;
  activePackages: number;
  monthlyRevenue: Array<{
    month: string;
    revenue: number;
    bookings: number;
  }>;
  popularPackages: Array<{
    packageId: string;
    title: string;
    bookingsCount: number;
    totalRevenue: number;
    imageUrl?: string | null;
    pricePerGuest?: number;
  }>;
  recentBookings: Array<{
    id: string;
    packageId: string;
    packageTitle: string;
    customerId: string;
    customerName: string;
    customerEmail: string;
    eventDate: string;
    guestCount: number;
    totalPrice: number;
    status: string;
    paymentStatus: string;
    createdAt: string;
  }>;
}

export async function getManagerDashboardSummary(
  managerId: string,
  query: ManagerAnalyticsQuery = {},
): Promise<ManagerDashboardStats> {
  // `bookings.managerId` and `packages.managerId` are stored as ObjectIds —
  // matching the raw string returns zero documents. Hedge both forms so
  // either storage style matches.
  const managerOid = ObjectId.isValid(managerId) ? new ObjectId(managerId) : null;
  const managerIdFilter = managerOid ? { $in: [managerOid, managerId] } : managerId;
  const matchStage: Record<string, unknown> = { managerId: managerIdFilter };

  if (query.dateFrom || query.dateTo) {
    const createdAtFilter: Record<string, Date> = {};
    if (query.dateFrom) createdAtFilter.$gte = new Date(query.dateFrom);
    if (query.dateTo) createdAtFilter.$lte = new Date(query.dateTo);
    matchStage.createdAt = createdAtFilter;
  }

  const [bookingFacet] = await db
    .collection(BOOKINGS_COLLECTION)
    .aggregate([
      { $match: matchStage },
      {
        $facet: {
          statusCounts: [
            {
              $group: {
                _id: "$bookingStatus",
                count: { $sum: 1 },
              },
            },
          ],
          revenueStats: [
            {
              $match: {
                paymentStatus: "Paid",
                bookingStatus: { $nin: ["Rejected", "Cancelled"] },
              },
            },
            {
              $group: {
                _id: null,
                totalRevenue: { $sum: { $ifNull: ["$totalAmount", 0] } },
              },
            },
          ],
          pendingPaymentStats: [
            {
              $match: {
                paymentStatus: { $ne: "Paid" },
                bookingStatus: { $in: ["Confirmed", "Preparation", "In Progress", "Completed"] },
              },
            },
            {
              $group: {
                _id: null,
                count: { $sum: 1 },
                amount: { $sum: { $ifNull: ["$totalAmount", 0] } },
              },
            },
          ],
          monthlyRevenue: [
            {
              $match: {
                paymentStatus: "Paid",
                bookingStatus: { $nin: ["Rejected", "Cancelled"] },
              },
            },
            {
              $group: {
                _id: {
                  year: { $year: { $ifNull: ["$createdAt", new Date()] } },
                  month: { $month: { $ifNull: ["$createdAt", new Date()] } },
                },
                revenue: { $sum: { $ifNull: ["$totalAmount", 0] } },
                bookings: { $sum: 1 },
              },
            },
            { $sort: { "_id.year": -1, "_id.month": -1 } },
            { $limit: 6 },
          ],
          popularPackages: [
            {
              $match: {
                bookingStatus: { $nin: ["Rejected", "Cancelled"] },
              },
            },
            {
              $group: {
                _id: "$packageId",
                packageTitle: { $first: "$packageSnapshot.name" },
                bookingsCount: { $sum: 1 },
                totalRevenue: {
                  $sum: {
                    $cond: [
                      { $eq: ["$paymentStatus", "Paid"] },
                      { $ifNull: ["$totalAmount", 0] },
                      0,
                    ],
                  },
                },
              },
            },
            { $sort: { bookingsCount: -1, totalRevenue: -1 } },
            { $limit: 5 },
          ],
          recentBookings: [
            { $sort: { createdAt: -1 } },
            { $limit: 5 },
          ],
        },
      },
    ])
    .toArray();

  const statusMap = new Map<string, number>();
  for (const item of (bookingFacet?.statusCounts ?? []) as Array<{ _id: string; count: number }>) {
    statusMap.set(item._id, item.count);
  }

  const pendingRequests = statusMap.get("Pending") ?? 0;
  const confirmedEvents =
    (statusMap.get("Confirmed") ?? 0) +
    (statusMap.get("Preparation") ?? 0) +
    (statusMap.get("In Progress") ?? 0);
  const completedEvents = statusMap.get("Completed") ?? 0;
  const rejectedBookings = statusMap.get("Rejected") ?? 0;
  const cancelledBookings = statusMap.get("Cancelled") ?? 0;
  const totalBookings =
    pendingRequests +
    confirmedEvents +
    completedEvents +
    rejectedBookings +
    cancelledBookings;

  const totalRevenue =
    (bookingFacet?.revenueStats?.[0] as { totalRevenue?: number } | undefined)?.totalRevenue ?? 0;
  const pendingPaymentsCount =
    (bookingFacet?.pendingPaymentStats?.[0] as { count?: number } | undefined)?.count ?? 0;
  const pendingPaymentsAmount =
    (bookingFacet?.pendingPaymentStats?.[0] as { amount?: number } | undefined)?.amount ?? 0;

  // Package counts for this manager
  const [totalPackages, activePackages] = await Promise.all([
    db.collection(PACKAGES_COLLECTION).countDocuments({ managerId: managerIdFilter }),
    db.collection(PACKAGES_COLLECTION).countDocuments({ managerId: managerIdFilter, isActive: { $ne: false } }),
  ]);

  // Enrich popular packages with package image & price
  const rawPopular = (bookingFacet?.popularPackages ?? []) as Array<{
    _id: string | ObjectId;
    packageTitle?: string;
    bookingsCount: number;
    totalRevenue: number;
  }>;

  const packageObjectIds = rawPopular
    .map((p) => p._id)
    .filter((id): id is ObjectId | string => id instanceof ObjectId || (typeof id === "string" && ObjectId.isValid(id)))
    .map((id) => (id instanceof ObjectId ? id : new ObjectId(id)));

  const packageDocs =
    packageObjectIds.length > 0
      ? await db
          .collection(PACKAGES_COLLECTION)
          .find({ _id: { $in: packageObjectIds } })
          .project({ title: 1, imageUrl: 1, images: 1, pricePerGuest: 1, basePrice: 1 })
          .toArray()
      : [];

  const packageMap = new Map(packageDocs.map((doc) => [doc._id.toString(), doc]));

  const popularPackages = rawPopular.map((item) => {
    const pkg = packageMap.get(String(item._id));
    const images = Array.isArray(pkg?.images) ? (pkg.images as string[]) : [];
    const imageUrl =
      typeof pkg?.imageUrl === "string"
        ? pkg.imageUrl
        : typeof images[0] === "string"
          ? images[0]
          : null;
    return {
      packageId: String(item._id),
      title:
        typeof pkg?.title === "string"
          ? pkg.title
          : item.packageTitle || "Catering Package",
      bookingsCount: item.bookingsCount,
      totalRevenue: item.totalRevenue,
      imageUrl,
      pricePerGuest:
        typeof pkg?.pricePerGuest === "number"
          ? pkg.pricePerGuest
          : typeof pkg?.basePrice === "number"
            ? pkg.basePrice
            : undefined,
    };
  });

  // Enrich recent bookings with actual customer info from MongoDB `user` collection
  const rawRecent = (bookingFacet?.recentBookings ?? []) as Array<Record<string, unknown>>;
  const customerIds = Array.from(
    new Set(
      rawRecent
        .map((b) => b.customerId)
        .filter((id): id is string => typeof id === "string" && ObjectId.isValid(id)),
    ),
  ).map((id) => new ObjectId(id));

  const customerDocs =
    customerIds.length > 0
      ? await db
          .collection(USERS_COLLECTION)
          .find({ _id: { $in: customerIds } })
          .project({ name: 1, email: 1 })
          .toArray()
      : [];
  const customerMap = new Map(customerDocs.map((u) => [u._id.toString(), u]));

  const recentBookings = rawRecent.map((b) => {
    const cid = typeof b.customerId === "string" ? b.customerId : "";
    const customer = customerMap.get(cid);
    return {
      id: b._id instanceof ObjectId ? b._id.toString() : String(b._id ?? ""),
      packageId:
        b.packageId instanceof ObjectId
          ? b.packageId.toString()
          : typeof b.packageId === "string"
            ? b.packageId
            : "",
      packageTitle:
        typeof (b.packageSnapshot as { name?: unknown } | undefined)?.name === "string"
          ? (b.packageSnapshot as { name: string }).name
          : typeof b.packageTitle === "string"
            ? b.packageTitle
            : "",
      customerId: cid,
      customerName:
        typeof customer?.name === "string" && customer.name
          ? customer.name
          : typeof b.customerName === "string"
            ? b.customerName
            : "",
      customerEmail:
        typeof customer?.email === "string" && customer.email
          ? customer.email
          : typeof b.customerEmail === "string"
            ? b.customerEmail
            : "",
      eventDate:
        b.eventDate instanceof Date
          ? b.eventDate.toISOString()
          : typeof b.eventDate === "string"
            ? b.eventDate
            : "",
      guestCount: typeof b.guestCount === "number" ? b.guestCount : 0,
      totalPrice: typeof b.totalAmount === "number" ? b.totalAmount : 0,
      status: typeof b.bookingStatus === "string" ? b.bookingStatus : "Pending",
      paymentStatus: typeof b.paymentStatus === "string" ? b.paymentStatus : "Unpaid",
      createdAt:
        b.createdAt instanceof Date
          ? b.createdAt.toISOString()
          : typeof b.createdAt === "string"
            ? b.createdAt
            : new Date().toISOString(),
    };
  });

  const monthlyRevenue = (
    (bookingFacet?.monthlyRevenue ?? []) as Array<{
      _id: { year: number; month: number };
      revenue: number;
      bookings: number;
    }>
  )
    .map((m) => ({
      month: `${m._id.year}-${String(m._id.month).padStart(2, "0")}`,
      revenue: m.revenue,
      bookings: m.bookings,
    }))
    .reverse();

  return {
    totalBookings,
    pendingRequests,
    confirmedEvents,
    completedEvents,
    rejectedBookings,
    cancelledBookings,
    totalRevenue,
    pendingPaymentsCount,
    pendingPaymentsAmount,
    totalPackages,
    activePackages,
    monthlyRevenue,
    popularPackages,
    recentBookings,
  };
}
