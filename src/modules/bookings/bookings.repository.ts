import { ObjectId, type Document } from "mongodb";
import { db } from "../../config/database.js";
import type { BookingPaymentStatus, BookingStatus } from "../../types/index.js";

const BOOKINGS_COLLECTION = "bookings";

export interface BookingPackageSnapshot {
  name: string;
  pricePerPerson: number;
  currency: string;
  image?: string;
  categoryName?: string;
  minGuestCount: number;
  /** Legacy documents only — carried through for older booking records. */
  servingStyle?: string;
}

export interface NewBookingData {
  bookingRef: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: ObjectId;
  packageId: ObjectId;
  packageSnapshot: BookingPackageSnapshot;
  eventDate: string;
  eventLocation: string;
  eventType?: string;
  guestCount: number;
  specialInstructions?: string;
  totalAmount: number;
  currency: string;
  bookingStatus: "Pending";
  paymentStatus: "Unpaid";
}

export interface BookingRecord {
  id: string;
  bookingRef: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: string;
  packageId: string;
  packageSnapshot: BookingPackageSnapshot;
  eventDate: string;
  eventLocation: string;
  eventType?: string;
  guestCount: number;
  specialInstructions?: string;
  totalAmount: number;
  currency: string;
  bookingStatus: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  /** Set when a manager rejects the request (FR-064). */
  rejectionReason?: string;
  createdAt: string;
}

interface BookingDoc extends NewBookingData, Document {
  _id: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

function toBookingRecord(doc: BookingDoc): BookingRecord {
  return {
    id: doc._id.toString(),
    bookingRef: doc.bookingRef,
    customerId: doc.customerId,
    customerName: doc.customerName,
    customerEmail: doc.customerEmail,
    managerId: doc.managerId.toString(),
    packageId: doc.packageId.toString(),
    packageSnapshot: doc.packageSnapshot,
    // Older documents may predate the required eventDate field — normalise
    // so a single malformed record can't crash every booking page's
    // `eventDate.slice(...)` rendering.
    eventDate: typeof doc.eventDate === "string" ? doc.eventDate : "",
    eventLocation: doc.eventLocation,
    ...(doc.eventType ? { eventType: doc.eventType } : {}),
    guestCount: doc.guestCount,
    ...(doc.specialInstructions ? { specialInstructions: doc.specialInstructions } : {}),
    totalAmount: doc.totalAmount,
    currency: doc.currency,
    bookingStatus: doc.bookingStatus,
    paymentStatus: doc.paymentStatus,
    ...(typeof doc.rejectionReason === "string" && doc.rejectionReason
      ? { rejectionReason: doc.rejectionReason }
      : {}),
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function createBookingDoc(data: NewBookingData): Promise<BookingRecord> {
  const now = new Date();
  const doc: BookingDoc = {
    _id: new ObjectId(),
    ...data,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection<BookingDoc>(BOOKINGS_COLLECTION).insertOne(doc);
  return toBookingRecord(doc);
}

/**
 * Statuses that still represent a live booking request. A booking in any of
 * them blocks an identical re-submission (see `findActiveDuplicateBooking`).
 */
const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = [
  "Pending",
  "Confirmed",
  "Preparation",
  "In Progress",
];

/**
 * Duplicate guard for `POST /bookings`: one customer must not be able to
 * store the same live request twice (double-clicked submit button, retried
 * form, flaky network). Without it every manager dashboard would show the
 * identical request twice. A previous request that was rejected or cancelled
 * does not block a fresh attempt.
 */
export async function findActiveDuplicateBooking(
  customerId: string,
  packageId: string,
  eventDate: string,
): Promise<BookingRecord | null> {
  if (!ObjectId.isValid(packageId)) return null;
  const filter: Record<string, unknown> = {
    customerId,
    packageId: new ObjectId(packageId),
    eventDate,
    bookingStatus: { $in: [...ACTIVE_BOOKING_STATUSES] },
  };
  const doc = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .findOne(filter);
  return doc ? toBookingRecord(doc) : null;
}

export async function findBookingsByCustomer(
  customerId: string,
): Promise<BookingRecord[]> {
  const docs = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .find({ customerId }, { sort: { createdAt: -1 } })
    .toArray();
  return docs.map(toBookingRecord);
}

/**
 * Filters supported by both the array and the paginated manager list query.
 */
export interface ManagerBookingsFilters {
  status?: string;
  paymentStatus?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** Escape user input before it is embedded in a $regex pattern. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Shared query builder for the manager-facing queue. Every authorized manager
 * sees every request (the queue is platform-wide), so this deliberately does
 * NOT scope by `managerId` — each row still carries its own `managerId` for
 * ownership display and for pages that must stay revenue-scoped.
 *
 * Historical bugs this shape still guards against (they made the endpoint
 * come back empty):
 *   - the status field is `bookingStatus`, not `status`;
 *   - `q` searched `packageTitle`, a field that does not exist on any
 *     document (the name lives in `packageSnapshot.name`).
 */
function buildManagerBookingsQuery(
  filters: ManagerBookingsFilters,
): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filters.status) query.bookingStatus = filters.status;
  if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
  if (filters.q) {
    const pattern = { $regex: escapeRegex(filters.q), $options: "i" };
    query.$or = [
      { customerName: pattern },
      { customerEmail: pattern },
      { eventLocation: pattern },
      { "packageSnapshot.name": pattern },
    ];
  }
  if (filters.dateFrom || filters.dateTo) {
    const dateFilter: Record<string, string> = {};
    if (filters.dateFrom) dateFilter.$gte = filters.dateFrom;
    if (filters.dateTo) dateFilter.$lte = filters.dateTo;
    query.eventDate = dateFilter;
  }
  return query;
}

/**
 * Booking document → DTO. Tolerates both the canonical shape (created by
 * `createBookingDoc`) and older documents that used `packageTitle` /
 * `pricePerGuest` / `status`, so every read path agrees on one record shape.
 */
function docToRecord(doc: Document): BookingRecord {
  return {
    id: String(doc._id),
    bookingRef: typeof doc.bookingRef === "string" ? doc.bookingRef : String(doc._id),
    packageId:
      typeof doc.packageId === "string"
        ? doc.packageId
        : doc.packageId instanceof ObjectId
          ? doc.packageId.toString()
          : "",
    packageSnapshot:
      doc.packageSnapshot && typeof doc.packageSnapshot === "object"
        ? (doc.packageSnapshot as BookingPackageSnapshot)
        : {
            name: typeof doc.packageTitle === "string" ? doc.packageTitle : "",
            pricePerPerson: typeof doc.pricePerGuest === "number" ? doc.pricePerGuest : 0,
            currency: "usd",
            minGuestCount: 10,
            servingStyle:
              typeof doc.servingStyle === "string" ? doc.servingStyle : "Buffet",
          },
    managerId:
      doc.managerId instanceof ObjectId
        ? doc.managerId.toString()
        : typeof doc.managerId === "string"
          ? doc.managerId
          : "",
    customerId: typeof doc.customerId === "string" ? doc.customerId : "",
    customerName: typeof doc.customerName === "string" ? doc.customerName : "",
    customerEmail: typeof doc.customerEmail === "string" ? doc.customerEmail : "",
    eventDate: typeof doc.eventDate === "string" ? doc.eventDate : "",
    guestCount: typeof doc.guestCount === "number" ? doc.guestCount : 0,
    totalAmount:
      typeof doc.totalAmount === "number"
        ? doc.totalAmount
        : typeof doc.totalPrice === "number"
          ? doc.totalPrice
          : 0,
    currency: typeof doc.currency === "string" ? doc.currency : "usd",
    eventLocation: typeof doc.eventLocation === "string" ? doc.eventLocation : "",
    eventType: typeof doc.eventType === "string" ? doc.eventType : undefined,
    specialInstructions:
      typeof doc.specialInstructions === "string" ? doc.specialInstructions : undefined,
    bookingStatus: (typeof doc.bookingStatus === "string"
      ? doc.bookingStatus
      : typeof doc.status === "string"
        ? doc.status
        : "Pending") as "Pending",
    paymentStatus: (typeof doc.paymentStatus === "string"
      ? doc.paymentStatus
      : "Unpaid") as "Unpaid",
    ...(typeof doc.rejectionReason === "string" && doc.rejectionReason
      ? { rejectionReason: doc.rejectionReason }
      : {}),
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : new Date().toISOString(),
  };
}

/**
 * Full (unpaginated) list of the manager queue, newest first, enriched with
 * the customers' current profile details. This is the shape the dashboard
 * pages consume (`BookingCreatedRecord[]`).
 */
export async function findManagerBookingsFiltered(
  filters: ManagerBookingsFilters,
): Promise<EnrichedManagerBooking[]> {
  const query = buildManagerBookingsQuery(filters);
  const docs = await db
    .collection(BOOKINGS_COLLECTION)
    .find(query)
    .sort({ createdAt: -1 })
    .toArray();
  return enrichBookingsWithCustomers(docs.map(docToRecord));
}

export async function findBookingById(id: string): Promise<BookingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const d = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .findOne({ _id: new ObjectId(id) });
  if (!d) return null;
  return {
    id: d._id.toString(),
    bookingRef: d.bookingRef,
    customerId: d.customerId,
    customerName: d.customerName,
    customerEmail: d.customerEmail,
    managerId: d.managerId.toString(),
    packageId: d.packageId.toString(),
    packageSnapshot: d.packageSnapshot,
    eventDate: d.eventDate,
    eventLocation: d.eventLocation,
    ...(d.eventType ? { eventType: d.eventType } : {}),
    guestCount: d.guestCount,
    ...(d.specialInstructions ? { specialInstructions: d.specialInstructions } : {}),
    totalAmount: d.totalAmount,
    currency: d.currency,
    bookingStatus: d.bookingStatus,
    paymentStatus: d.paymentStatus,
    ...(typeof d.rejectionReason === "string" && d.rejectionReason
      ? { rejectionReason: d.rejectionReason }
      : {}),
    createdAt: d.createdAt.toISOString(),
  };
}

export async function updateBookingStatus(
  id: string,
  bookingStatus: string,
  /**
   * When set, the write only lands if the document still carries this status:
   * a second manager advancing the same booking concurrently gets `null`
   * instead of silently overwriting the other manager's write.
   */
  expectedStatus?: BookingStatus,
): Promise<BookingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const filter: Record<string, unknown> = { _id: new ObjectId(id) };
  if (expectedStatus) filter.bookingStatus = expectedStatus;
  const d = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .findOneAndUpdate(
      filter,
      { $set: { bookingStatus: bookingStatus as "Pending", updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  if (!d) return null;
  return {
    id: d._id.toString(),
    bookingRef: d.bookingRef,
    customerId: d.customerId,
    customerName: d.customerName,
    customerEmail: d.customerEmail,
    managerId: d.managerId.toString(),
    packageId: d.packageId.toString(),
    packageSnapshot: d.packageSnapshot,
    eventDate: d.eventDate,
    eventLocation: d.eventLocation,
    ...(d.eventType ? { eventType: d.eventType } : {}),
    guestCount: d.guestCount,
    ...(d.specialInstructions ? { specialInstructions: d.specialInstructions } : {}),
    totalAmount: d.totalAmount,
    currency: d.currency,
    bookingStatus: d.bookingStatus,
    paymentStatus: d.paymentStatus,
    ...(typeof d.rejectionReason === "string" && d.rejectionReason
      ? { rejectionReason: d.rejectionReason }
      : {}),
    createdAt: d.createdAt.toISOString(),
  };
}

export interface EnrichedManagerBooking extends BookingRecord {
  customerPhone?: string;
  customerImage?: string | null;
  rejectionReason?: string;
}

async function enrichBookingsWithCustomers(
  bookings: BookingRecord[],
): Promise<EnrichedManagerBooking[]> {
  if (bookings.length === 0) return [];
  const customerIds = Array.from(
    new Set(
      bookings
        .map((b) => b.customerId)
        .filter((id) => typeof id === "string" && ObjectId.isValid(id)),
    ),
  ).map((id) => new ObjectId(id));

  const users =
    customerIds.length > 0
      ? await db
          .collection("user")
          .find({ _id: { $in: customerIds } })
          .project({ name: 1, email: 1, phone: 1, image: 1 })
          .toArray()
      : [];

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return bookings.map((b) => {
    const user = userMap.get(b.customerId);
    return {
      ...b,
      customerName:
        typeof user?.name === "string" && user.name ? user.name : b.customerName,
      customerEmail:
        typeof user?.email === "string" && user.email ? user.email : b.customerEmail,
      ...(typeof user?.phone === "string" ? { customerPhone: user.phone } : {}),
      customerImage: typeof user?.image === "string" ? user.image : null,
    };
  });
}

export async function findManagerBookingsPaginated(
  filters: ManagerBookingsFilters & {
    page: number;
    limit: number;
  },
): Promise<{
  items: EnrichedManagerBooking[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const query = buildManagerBookingsQuery(filters);

  const skip = (filters.page - 1) * filters.limit;
  const [docs, total] = await Promise.all([
    db
      .collection(BOOKINGS_COLLECTION)
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(filters.limit)
      .toArray(),
    db.collection(BOOKINGS_COLLECTION).countDocuments(query),
  ]);

  const items = await enrichBookingsWithCustomers(docs.map(docToRecord));
  return {
    items,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    },
  };
}

export async function findEnrichedBookingById(
  id: string,
): Promise<EnrichedManagerBooking | null> {
  const booking = await findBookingById(id);
  if (!booking) return null;
  const [enriched] = await enrichBookingsWithCustomers([booking]);
  return enriched ?? booking;
}

export async function updateBookingDecision(
  id: string,
  status: "Confirmed" | "Rejected",
  reason?: string,
  /**
   * Expected current status (`Pending`): with every manager now able to act
   * on the shared queue, the guard makes a concurrent accept/reject a clean
   * conflict instead of last-write-wins.
   */
  expectedStatus?: BookingStatus,
): Promise<BookingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  // `bookingStatus` is the canonical field every reader consults; writing
  // `status` instead left decisions invisible to /bookings/me and detail views.
  const $set: Record<string, unknown> = {
    bookingStatus: status,
    updatedAt: new Date(),
  };
  if (reason) $set.rejectionReason = reason;

  const filter: Record<string, unknown> = { _id: new ObjectId(id) };
  if (expectedStatus) filter.bookingStatus = expectedStatus;

  const updated = await db
    .collection("bookings")
    .findOneAndUpdate(filter, { $set }, { returnDocument: "after" });
  if (!updated) return null;
  return findBookingById(id);
}
