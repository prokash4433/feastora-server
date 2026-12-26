import { ObjectId } from "mongodb";
import { db } from "../../config/database.js";
import type { ManagerPaymentsQuery } from "./payments.validation.js";

const PAYMENTS_COLLECTION = "payments";
const BOOKINGS_COLLECTION = "bookings";
const USERS_COLLECTION = "user";

export interface PaymentRecord {
  id: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: string;
  packageTitle: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  paidAt?: string;
  createdAt: string;
}

export async function createPendingPaymentDoc(data: {
  bookingId: string;
  customerId: string;
  managerId: string;
  packageTitle: string;
  amount: number;
  stripeSessionId: string;
}): Promise<void> {
  const now = new Date();
  await db.collection(PAYMENTS_COLLECTION).insertOne({
    bookingId: data.bookingId,
    customerId: data.customerId,
    managerId: data.managerId,
    packageTitle: data.packageTitle,
    amount: data.amount,
    currency: "usd",
    status: "Pending",
    provider: "stripe",
    stripeSessionId: data.stripeSessionId,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Idempotent webhook fulfillment: marks the payment Paid and updates the
 * booking's `paymentStatus` to `"Paid"`. Never callable by managers directly.
 */
export async function fulfillStripePayment(params: {
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  bookingId?: string;
}): Promise<{ fulfilled: boolean; alreadyPaid: boolean }> {
  const now = new Date();
  let bookingId = params.bookingId;

  if (params.stripeSessionId) {
    const existingPayment = await db
      .collection(PAYMENTS_COLLECTION)
      .findOne({ stripeSessionId: params.stripeSessionId });

    if (existingPayment) {
      if (existingPayment.status === "Paid") {
        return { fulfilled: false, alreadyPaid: true };
      }
      bookingId =
        typeof existingPayment.bookingId === "string"
          ? existingPayment.bookingId
          : bookingId;

      await db.collection(PAYMENTS_COLLECTION).updateOne(
        { _id: existingPayment._id },
        {
          $set: {
            status: "Paid",
            ...(params.stripePaymentIntentId
              ? { stripePaymentIntentId: params.stripePaymentIntentId }
              : {}),
            paidAt: now,
            updatedAt: now,
          },
        },
      );
    }
  }

  if (bookingId && ObjectId.isValid(bookingId)) {
    await db.collection(BOOKINGS_COLLECTION).updateOne(
      { _id: new ObjectId(bookingId), paymentStatus: { $ne: "Paid" } },
      { $set: { paymentStatus: "Paid", updatedAt: now } },
    );
    return { fulfilled: true, alreadyPaid: false };
  }

  return { fulfilled: false, alreadyPaid: false };
}

export async function findManagerPaymentsAndSummary(
  managerId: string,
  filters: ManagerPaymentsQuery,
) {
  // Bookings store `managerId` as an ObjectId; matching the raw string
  // returns zero documents. Hedge both forms so either style matches.
  const managerOid = ObjectId.isValid(managerId) ? new ObjectId(managerId) : null;
  const managerIdFilter = managerOid ? { $in: [managerOid, managerId] } : managerId;
  const query: Record<string, unknown> = { managerId: managerIdFilter };
  if (filters.status) query.status = filters.status;
  if (filters.q) {
    query.$or = [
      { packageTitle: { $regex: filters.q, $options: "i" } },
      { stripeSessionId: { $regex: filters.q, $options: "i" } },
    ];
  }

  const skip = (filters.page - 1) * filters.limit;

  const [paymentDocs, total, paidAgg, pendingBookings] = await Promise.all([
    db
      .collection(PAYMENTS_COLLECTION)
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(filters.limit)
      .toArray(),
    db.collection(PAYMENTS_COLLECTION).countDocuments(query),
    db
      .collection(BOOKINGS_COLLECTION)
      .aggregate([
        {
          $match: {
            managerId: managerIdFilter,
            paymentStatus: "Paid",
            bookingStatus: { $nin: ["Rejected", "Cancelled"] },
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: { $ifNull: ["$totalAmount", 0] } },
            paidCount: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection(BOOKINGS_COLLECTION)
      .find({
        managerId: managerIdFilter,
        paymentStatus: { $ne: "Paid" },
        bookingStatus: { $in: ["Confirmed", "Preparation", "In Progress", "Completed"] },
      })
      .sort({ eventDate: 1 })
      .toArray(),
  ]);

  // Enrich customer names/emails from MongoDB `user` collection
  const customerIds = Array.from(
    new Set(
      [...paymentDocs, ...pendingBookings]
        .map((d) => d.customerId)
        .filter((id): id is string => typeof id === "string" && ObjectId.isValid(id)),
    ),
  ).map((id) => new ObjectId(id));

  const users =
    customerIds.length > 0
      ? await db
          .collection(USERS_COLLECTION)
          .find({ _id: { $in: customerIds } })
          .project({ name: 1, email: 1 })
          .toArray()
      : [];
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const items: PaymentRecord[] = paymentDocs.map((doc) => {
    const cid = typeof doc.customerId === "string" ? doc.customerId : "";
    const user = userMap.get(cid);
    return {
      id: doc._id.toString(),
      bookingId: typeof doc.bookingId === "string" ? doc.bookingId : "",
      customerId: cid,
      customerName: typeof user?.name === "string" ? user.name : "",
      customerEmail: typeof user?.email === "string" ? user.email : "",
      managerId: typeof doc.managerId === "string" ? doc.managerId : "",
      packageTitle: typeof doc.packageTitle === "string" ? doc.packageTitle : "",
      amount: typeof doc.amount === "number" ? doc.amount : 0,
      currency: typeof doc.currency === "string" ? doc.currency : "usd",
      status: typeof doc.status === "string" ? doc.status : "Pending",
      provider: typeof doc.provider === "string" ? doc.provider : "stripe",
      ...(typeof doc.stripeSessionId === "string"
        ? { stripeSessionId: doc.stripeSessionId }
        : {}),
      ...(typeof doc.stripePaymentIntentId === "string"
        ? { stripePaymentIntentId: doc.stripePaymentIntentId }
        : {}),
      ...(doc.paidAt instanceof Date ? { paidAt: doc.paidAt.toISOString() } : {}),
      createdAt:
        doc.createdAt instanceof Date
          ? doc.createdAt.toISOString()
          : new Date().toISOString(),
    };
  });

  const pendingPayments = pendingBookings.map((b) => {
    const cid = typeof b.customerId === "string" ? b.customerId : "";
    const user = userMap.get(cid);
    return {
      bookingId: b._id.toString(),
      packageTitle:
        typeof (b.packageSnapshot as { name?: unknown } | undefined)?.name === "string"
          ? (b.packageSnapshot as { name: string }).name
          : typeof b.packageTitle === "string"
            ? b.packageTitle
            : "",
      customerId: cid,
      customerName:
        typeof user?.name === "string" && user.name
          ? user.name
          : typeof b.customerName === "string"
            ? b.customerName
            : "",
      customerEmail:
        typeof user?.email === "string" && user.email
          ? user.email
          : typeof b.customerEmail === "string"
            ? b.customerEmail
            : "",
      eventDate: typeof b.eventDate === "string" ? b.eventDate : "",
      amount: typeof b.totalAmount === "number" ? b.totalAmount : 0,
      bookingStatus: typeof b.bookingStatus === "string" ? b.bookingStatus : "Confirmed",
      paymentStatus: typeof b.paymentStatus === "string" ? b.paymentStatus : "Unpaid",
    };
  });

  const totalRevenue =
    (paidAgg[0] as { totalRevenue?: number } | undefined)?.totalRevenue ?? 0;
  const paidCount =
    (paidAgg[0] as { paidCount?: number } | undefined)?.paidCount ?? 0;
  const pendingAmount = pendingPayments.reduce((sum, p) => sum + p.amount, 0);

  return {
    items,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    },
    summary: {
      totalRevenue,
      paidCount,
      pendingAmount,
      pendingCount: pendingPayments.length,
    },
    pendingPayments,
  };
}
