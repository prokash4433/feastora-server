import { ObjectId, type Document, type Filter } from "mongodb";
import { db } from "../../config/database.js";
import { fromMinorUnits, PAYABLE_BOOKING_STATUSES } from "../../config/payment.js";
import type { PaymentStatus } from "../../types/index.js";
import type { ManagerPaymentsQuery, PaymentHistoryQuery } from "./payments.validation.js";

const PAYMENTS_COLLECTION = "payments";
const BOOKINGS_COLLECTION = "bookings";
const USERS_COLLECTION = "user";


export interface PaymentRecord {
  id: string;
  transactionId: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: string;
  managerName: string;
  packageId: string;
  packageTitle: string;
  /** Guest count booked — snapshotted so the receipt can never drift. */
  guestCount: number;
  /** Price per person the booking was created with (major units). */
  pricePerPerson: number;
  amount: number;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  provider: string;
  paymentMethod: string;
  stripeSessionId?: string;
  /** Hosted Checkout URL of the in-flight attempt (server-side reuse only). */
  stripeSessionUrl?: string;
  stripePaymentIntentId?: string;
  failureReason?: string;
  paidAt?: string;
  refundedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface PaymentDoc extends Document {
  _id: ObjectId;
  transactionId?: string;
  bookingId: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  managerId: string;
  managerName?: string;
  packageId?: string;
  packageTitle?: string;
  guestCount?: number;
  pricePerPerson?: number;
  amount: number;
  amountMinor?: number;
  currency: string;
  status: PaymentStatus;
  provider?: string;
  paymentMethod?: string;
  stripeSessionId?: string;
  stripeSessionUrl?: string;
  stripePaymentIntentId?: string;
  failureReason?: string;
  paidAt?: Date;
  refundedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewPaymentAttempt {
  transactionId: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: string;
  managerName: string;
  packageId: string;
  packageTitle: string;
  guestCount: number;
  pricePerPerson: number;
  amount: number;
  amountMinor: number;
  currency: string;
}

/** `true` for MongoDB duplicate-key errors (E11000) — used as a concurrency signal. */
export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * Map a ledger document to its API shape.
 *
 * `includeCheckoutUrl` gates ONLY `stripeSessionUrl` (the live hosted-checkout
 * link — server-side reuse of an in-flight attempt). The provider reference
 * ids (`cs_…` / `pi_…`) are public identifiers and always travel, so receipts
 * can show the Stripe reference.
 */
function toPaymentRecord(doc: PaymentDoc, includeCheckoutUrl = false): PaymentRecord {
  return {
    id: doc._id.toString(),
    transactionId: doc.transactionId ?? doc._id.toString(),
    bookingId: doc.bookingId,
    customerId: doc.customerId,
    customerName: doc.customerName ?? "",
    customerEmail: doc.customerEmail ?? "",
    managerId: doc.managerId,
    managerName: doc.managerName ?? "",
    packageId: doc.packageId ?? "",
    packageTitle: doc.packageTitle ?? "",
    guestCount: typeof doc.guestCount === "number" ? doc.guestCount : 0,
    pricePerPerson: typeof doc.pricePerPerson === "number" ? doc.pricePerPerson : 0,
    amount: typeof doc.amount === "number" ? doc.amount : 0,
    amountMinor:
      typeof doc.amountMinor === "number"
        ? doc.amountMinor
        : fromMinorUnits(
            doc.currency ?? "USD",
            typeof doc.amount === "number" ? doc.amount : 0,
          ),
    currency: doc.currency ?? "USD",
    status: doc.status ?? "Pending",
    provider: doc.provider ?? "stripe",
    paymentMethod: doc.paymentMethod ?? "card",
    ...(doc.stripeSessionId ? { stripeSessionId: doc.stripeSessionId } : {}),
    ...(includeCheckoutUrl && doc.stripeSessionUrl
      ? { stripeSessionUrl: doc.stripeSessionUrl }
      : {}),
    ...(doc.stripePaymentIntentId
      ? { stripePaymentIntentId: doc.stripePaymentIntentId }
      : {}),
    ...(doc.failureReason ? { failureReason: doc.failureReason } : {}),
    ...(doc.paidAt instanceof Date ? { paidAt: doc.paidAt.toISOString() } : {}),
    ...(doc.refundedAt instanceof Date
      ? { refundedAt: doc.refundedAt.toISOString() }
      : {}),
    createdAt: (doc.createdAt ?? new Date()).toISOString(),
    updatedAt: (doc.updatedAt ?? doc.createdAt ?? new Date()).toISOString(),
  };
}

/**
 * Record a NEW payment attempt (status `Pending`) BEFORE the Stripe session
 * exists, so a crash between "insert" and "create session" can never leave a
 * paid session without a ledger row (the webhook looks sessions up by id).
 *
 * Throws a duplicate-key error when another Pending attempt already exists
 * for the booking — callers treat that as "reuse the in-flight attempt".
 */
export async function insertPaymentAttempt(
  data: NewPaymentAttempt,
): Promise<PaymentRecord> {
  const now = new Date();
  const doc: PaymentDoc = {
    _id: new ObjectId(),
    transactionId: data.transactionId,
    bookingId: data.bookingId,
    customerId: data.customerId,
    customerName: data.customerName,
    customerEmail: data.customerEmail,
    managerId: data.managerId,
    managerName: data.managerName,
    packageId: data.packageId,
    packageTitle: data.packageTitle,
    guestCount: data.guestCount,
    pricePerPerson: data.pricePerPerson,
    amount: data.amount,
    amountMinor: data.amountMinor,
    currency: data.currency,
    status: "Pending",
    provider: "stripe",
    paymentMethod: "card",
    createdAt: now,
    updatedAt: now,
  };
  await db.collection<PaymentDoc>(PAYMENTS_COLLECTION).insertOne(doc);
  return toPaymentRecord(doc, true);
}

/** Attach the Stripe session (id + hosted URL) to a Pending attempt. */
export async function attachStripeSession(
  transactionId: string,
  stripeSessionId: string,
  stripeSessionUrl: string,
): Promise<boolean> {
  const result = await db.collection<PaymentDoc>(PAYMENTS_COLLECTION).updateOne(
    { transactionId, status: "Pending" },
    {
      $set: {
        stripeSessionId,
        stripeSessionUrl,
        updatedAt: new Date(),
      },
    },
  );
  return result.modifiedCount === 1;
}

/** The most recent Pending attempt for a booking (the in-flight checkout). */
export async function findPendingAttempt(
  bookingId: string,
): Promise<PaymentRecord | null> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ bookingId, status: "Pending" }, { sort: { createdAt: -1 } });
  return doc ? toPaymentRecord(doc, true) : null;
}

/** The attempt that owns a given Stripe session id (webhook lookup path). */
export async function findPaymentBySessionId(
  stripeSessionId: string,
): Promise<PaymentRecord | null> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ stripeSessionId });
  return doc ? toPaymentRecord(doc, true) : null;
}

export async function findPaymentByTransactionId(
  transactionId: string,
): Promise<PaymentRecord | null> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ transactionId });
  return doc ? toPaymentRecord(doc, true) : null;
}

/** The single successful transaction of a booking (duplicate-payment gate). */
export async function findPaidTransaction(
  bookingId: string,
): Promise<PaymentRecord | null> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ bookingId, status: "Paid" }, { sort: { paidAt: -1 } });
  return doc ? toPaymentRecord(doc, true) : null;
}

/** Latest attempt of a booking regardless of status (for the payment panel). */
export async function findLatestAttempt(
  bookingId: string,
): Promise<PaymentRecord | null> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ bookingId }, { sort: { createdAt: -1 } });
  return doc ? toPaymentRecord(doc, true) : null;
}

/**
 * Mark a Pending attempt as Failed (expired session, declined payment).
 * Conditional on `Pending` so a late "failed" event can never overwrite an
 * already-recorded `Paid`.
 */
export async function markAttemptFailed(
  filter: {
    stripeSessionId?: string;
    stripePaymentIntentId?: string;
    transactionId?: string;
  },
  reason: string,
): Promise<boolean> {
  const query: Filter<PaymentDoc> = { status: "Pending" };
  // Drop undefined keys explicitly: the driver serialises `undefined` as
  // `null` by default, which would silently widen the match.
  for (const [key, value] of Object.entries(filter)) {
    if (value !== undefined) {
      (query as Record<string, unknown>)[key] = value;
    }
  }
  const result = await db.collection<PaymentDoc>(PAYMENTS_COLLECTION).updateOne(query, {
    $set: { status: "Failed", failureReason: reason, updatedAt: new Date() },
  });
  return result.modifiedCount === 1;
}

export interface MarkPaidResult {
  outcome: "paid" | "already_paid" | "not_found" | "amount_mismatch";
  payment?: PaymentRecord;
}

/**
 * Record a verified Stripe payment — the ONLY code path that can set
 * `Paid` (there is no endpoint, manager action or client payload that does).
 *
 * Order of operations matters for concurrency:
 *  1. read the attempt by session id
 *  2. verify amount + currency against the Stripe session AND our record
 *  3. conditional `Pending → Paid` update; the partial unique index
 *     (`bookingId` where `status: "Paid"`) rejects a second success even if
 *     two webhooks arrive at the same instant (E11000 → treated as paid)
 *  4. flip the booking's own `paymentStatus` (separate field, always `Paid`
 *     only after the above succeeded)
 */
export async function markSessionPaid(params: {
  stripeSessionId: string;
  stripePaymentIntentId?: string;
  stripeAmountMinor?: number | null;
  stripeCurrency?: string | null;
}): Promise<MarkPaidResult> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ stripeSessionId: params.stripeSessionId });

  if (!doc) return { outcome: "not_found" };
  if (doc.status === "Paid")
    return { outcome: "already_paid", payment: toPaymentRecord(doc, true) };

  const recordMinor =
    typeof doc.amountMinor === "number"
      ? doc.amountMinor
      : fromMinorUnits(doc.currency ?? "USD", doc.amount ?? 0);

  if (
    typeof params.stripeAmountMinor === "number" &&
    params.stripeAmountMinor !== recordMinor
  ) {
    return { outcome: "amount_mismatch", payment: toPaymentRecord(doc, true) };
  }
  if (
    typeof params.stripeCurrency === "string" &&
    params.stripeCurrency.toUpperCase() !== (doc.currency ?? "").toUpperCase()
  ) {
    return { outcome: "amount_mismatch", payment: toPaymentRecord(doc, true) };
  }

  const now = new Date();
  let updated: PaymentDoc | null;
  try {
    updated = await db.collection<PaymentDoc>(PAYMENTS_COLLECTION).findOneAndUpdate(
      { _id: doc._id, status: { $ne: "Paid" } },
      {
        $set: {
          status: "Paid",
          paidAt: now,
          updatedAt: now,
          ...(params.stripePaymentIntentId
            ? { stripePaymentIntentId: params.stripePaymentIntentId }
            : {}),
        },
        // A previously failed attempt that finally succeeds must not keep
        // showing the stale decline reason.
        ...(doc.failureReason ? { $unset: { failureReason: "" } } : {}),
      },
      { returnDocument: "after" },
    );
  } catch (error) {
    // The partial unique index fired: another webhook already recorded a
    // successful payment for this booking. That is the guard working.
    if (isDuplicateKeyError(error)) {
      const existing = await findPaidTransaction(doc.bookingId);
      return { outcome: "already_paid", ...(existing ? { payment: existing } : {}) };
    }
    throw error;
  }

  if (!updated) return { outcome: "already_paid", payment: toPaymentRecord(doc, true) };

  await markBookingPaymentStatus(doc.bookingId, "Paid");
  return { outcome: "paid", payment: toPaymentRecord(updated, true) };
}

/**
 * Flip the booking's own payment field. Conditional so duplicate/reordered
 * webhooks are idempotent; `bookingStatus` is never touched here — a failed
 * or missing payment can never change a booking back from `Completed`.
 */
export async function markBookingPaymentStatus(
  bookingId: string,
  status: "Paid" | "Refunded",
): Promise<boolean> {
  if (!ObjectId.isValid(bookingId)) return false;
  const result = await db
    .collection(BOOKINGS_COLLECTION)
    .updateOne(
      { _id: new ObjectId(bookingId), paymentStatus: { $ne: status } },
      { $set: { paymentStatus: status, updatedAt: new Date() } },
    );
  return result.modifiedCount === 1;
}

/**
 * Record a refund confirmed by Stripe (`charge.refunded`). Only reachable
 * from a signed webhook — nothing in the API can refund or mark `Refunded`.
 */
export async function markRefundedByPaymentIntent(
  stripePaymentIntentId: string,
): Promise<MarkPaidResult> {
  const doc = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOne({ stripePaymentIntentId, status: "Paid" });
  if (!doc) return { outcome: "not_found" };

  const now = new Date();
  const updated = await db
    .collection<PaymentDoc>(PAYMENTS_COLLECTION)
    .findOneAndUpdate(
      { _id: doc._id, status: "Paid" },
      { $set: { status: "Refunded", refundedAt: now, updatedAt: now } },
      { returnDocument: "after" },
    );
  if (!updated) return { outcome: "already_paid", payment: toPaymentRecord(doc, true) };

  await markBookingPaymentStatus(doc.bookingId, "Refunded");
  return { outcome: "paid", payment: toPaymentRecord(updated, true) };
}

/** Escape user input before it is embedded in a `$regex`. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Display names from the Better Auth `user` collection in ONE round trip.
 * Used to denormalise `managerName`/`customerName` onto a payment attempt so
 * the admin and manager tables never need an N+1 lookup at read time.
 */
export async function lookupUserDisplayNames(
  userIds: string[],
): Promise<Map<string, { name: string; email: string }>> {
  const ids = Array.from(new Set(userIds.filter((id) => ObjectId.isValid(id)))).map(
    (id) => new ObjectId(id),
  );
  if (ids.length === 0) return new Map();

  const users = await db
    .collection(USERS_COLLECTION)
    .find({ _id: { $in: ids } })
    .project({ name: 1, email: 1 })
    .toArray();

  return new Map(
    users.map((u) => [
      u._id.toString(),
      {
        name: typeof u.name === "string" ? u.name : "",
        email: typeof u.email === "string" ? u.email : "",
      },
    ]),
  );
}

/** `GET /payments/history` — the signed-in customer's own ledger. */
export async function findCustomerPayments(
  customerId: string,
  query: PaymentHistoryQuery,
): Promise<{
  items: PaymentRecord[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const filter: Filter<PaymentDoc> = { customerId };
  if (query.status) filter.status = query.status;

  const skip = (query.page - 1) * query.limit;
  const [docs, total] = await Promise.all([
    db
      .collection<PaymentDoc>(PAYMENTS_COLLECTION)
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    db.collection<PaymentDoc>(PAYMENTS_COLLECTION).countDocuments(filter),
  ]);

  return {
    items: docs.map((doc) => toPaymentRecord(doc)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/** Shape returned to managers (FR-068): transactions + revenue + awaiting payment. */
export interface ManagerPaymentsResult {
  items: PaymentRecord[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  summary: {
    totalRevenue: number;
    paidCount: number;
    pendingAmount: number;
    pendingCount: number;
    completedCount: number;
    awaitingPaymentCount: number;
    awaitingPaymentAmount: number;
  };
  /** Accepted bookings (Confirmed → Completed) whose invoice is still outstanding. */
  pendingPayments: Array<{
    bookingId: string;
    bookingRef: string;
    packageTitle: string;
    customerId: string;
    customerName: string;
    customerEmail: string;
    eventDate: string;
    guestCount: number;
    amount: number;
    currency: string;
    bookingStatus: string;
    paymentStatus: string;
  }>;
  /** Newest transactions for this manager only (dashboard "recent" card). */
  recentTransactions: PaymentRecord[];
}

/**
 * Manager payment view (FR-068). Scoped by `managerId` on BOTH collections,
 * so a manager can never see another business's money — and contains no
 * action that could mark anything Paid (FR-067: `payment:*` is absent from
 * the manager permission set).
 */
export async function findManagerPaymentsAndSummary(
  managerId: string,
  filters: ManagerPaymentsQuery,
): Promise<ManagerPaymentsResult> {
  // Bookings store `managerId` as an ObjectId; matching the raw string
  // returns zero documents. Hedge both forms so either style matches.
  const managerOid = ObjectId.isValid(managerId) ? new ObjectId(managerId) : null;
  const managerIdFilter = managerOid ? { $in: [managerOid, managerId] } : managerId;

  const query: Filter<PaymentDoc> = { managerId };
  if (filters.status) query.status = filters.status;
  if (filters.q) {
    const pattern = { $regex: escapeRegex(filters.q), $options: "i" as const };
    query.$or = [
      { packageTitle: pattern },
      { transactionId: pattern },
      { customerName: pattern },
      { stripeSessionId: pattern },
    ];
  }

  const skip = (filters.page - 1) * filters.limit;
  const paymentsCollection = db.collection<PaymentDoc>(PAYMENTS_COLLECTION);
  const bookingsCollection = db.collection(BOOKINGS_COLLECTION);

  // `payments.managerId` is stored as a plain string (the booking's id), so
  // the payments queries filter on it directly; `bookings.managerId` is an
  // ObjectId, so those queries keep the hedge below.
  const paymentsManagerFilter = { managerId };

  const [paymentDocs, total, revenueAgg, awaitingDocs, completedCount, recentDocs] =
    await Promise.all([
      paymentsCollection
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(filters.limit)
        .toArray(),
      paymentsCollection.countDocuments(query),
      paymentsCollection
        .aggregate<{ _id: null; total: number; count: number }>([
          { $match: { ...paymentsManagerFilter, status: "Paid" } },
          {
            $group: {
              _id: null,
              total: { $sum: { $ifNull: ["$amount", 0] } },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      bookingsCollection
        .find({
          managerId: managerIdFilter,
          bookingStatus: { $in: [...PAYABLE_BOOKING_STATUSES] },
          paymentStatus: { $ne: "Paid" },
        })
        .sort({ eventDate: 1 })
        .toArray(),
      bookingsCollection.countDocuments({
        managerId: managerIdFilter,
        bookingStatus: "Completed",
      }),
      paymentsCollection
        .find(paymentsManagerFilter)
        .sort({ createdAt: -1 })
        .limit(8)
        .toArray(),
    ]);

  // Enrich customer names/emails from the Better Auth `user` collection.
  const userIds = Array.from(
    new Set(
      [...paymentDocs, ...awaitingDocs, ...recentDocs]
        .map((d) => d.customerId)
        .filter((id): id is string => typeof id === "string" && ObjectId.isValid(id)),
    ),
  ).map((id) => new ObjectId(id));

  const users =
    userIds.length > 0
      ? await db
          .collection(USERS_COLLECTION)
          .find({ _id: { $in: userIds } })
          .project({ name: 1, email: 1 })
          .toArray()
      : [];
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const items = paymentDocs.map((doc) => {
    const record = toPaymentRecord(doc);
    const user = userMap.get(record.customerId);
    return {
      ...record,
      customerName:
        record.customerName || (typeof user?.name === "string" ? user.name : ""),
      customerEmail:
        record.customerEmail || (typeof user?.email === "string" ? user.email : ""),
    };
  });

  const pendingPayments = awaitingDocs.map((b) => {
    const customerId = typeof b.customerId === "string" ? b.customerId : "";
    const user = userMap.get(customerId);
    const snapshot = (b.packageSnapshot ?? {}) as {
      name?: unknown;
      pricePerPerson?: unknown;
    };
    return {
      bookingId: b._id.toString(),
      bookingRef: typeof b.bookingRef === "string" ? b.bookingRef : b._id.toString(),
      packageTitle:
        typeof snapshot.name === "string"
          ? snapshot.name
          : typeof b.packageTitle === "string"
            ? b.packageTitle
            : "",
      customerId,
      customerName:
        (typeof user?.name === "string" && user.name ? user.name : "") ||
        (typeof b.customerName === "string" ? b.customerName : ""),
      customerEmail:
        (typeof user?.email === "string" && user.email ? user.email : "") ||
        (typeof b.customerEmail === "string" ? b.customerEmail : ""),
      eventDate: typeof b.eventDate === "string" ? b.eventDate : "",
      guestCount: typeof b.guestCount === "number" ? b.guestCount : 0,
      amount: typeof b.totalAmount === "number" ? b.totalAmount : 0,
      currency: typeof b.currency === "string" ? b.currency : "BDT",
      bookingStatus: typeof b.bookingStatus === "string" ? b.bookingStatus : "Completed",
      paymentStatus: typeof b.paymentStatus === "string" ? b.paymentStatus : "Unpaid",
    };
  });

  const revenue = revenueAgg[0];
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
      totalRevenue: revenue?.total ?? 0,
      paidCount: revenue?.count ?? 0,
      pendingAmount,
      pendingCount: pendingPayments.length,
      completedCount,
      awaitingPaymentCount: pendingPayments.length,
      awaitingPaymentAmount: pendingAmount,
    },
    pendingPayments,
    recentTransactions: recentDocs.map((doc) => toPaymentRecord(doc)),
  };
}
