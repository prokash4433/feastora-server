import { ObjectId, type Document } from "mongodb";
import { db } from "../../config/database.js";

const BOOKINGS_COLLECTION = "bookings";

export interface BookingPackageSnapshot {
  name: string;
  pricePerPerson: number;
  currency: string;
  image?: string;
  categoryName?: string;
  minGuestCount: number;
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
  bookingStatus: "Pending";
  paymentStatus: "Unpaid";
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
    eventDate: doc.eventDate,
    eventLocation: doc.eventLocation,
    ...(doc.eventType ? { eventType: doc.eventType } : {}),
    guestCount: doc.guestCount,
    ...(doc.specialInstructions ? { specialInstructions: doc.specialInstructions } : {}),
    totalAmount: doc.totalAmount,
    currency: doc.currency,
    bookingStatus: doc.bookingStatus,
    paymentStatus: doc.paymentStatus,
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

export async function findBookingsByCustomer(
  customerId: string,
): Promise<BookingRecord[]> {
  const docs = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .find({ customerId }, { sort: { createdAt: -1 } })
    .toArray();
  return docs.map(toBookingRecord);
}

export async function findManagerBookings(managerId: string): Promise<BookingRecord[]> {
  if (!ObjectId.isValid(managerId)) return [];
  const docs = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .find({ managerId: new ObjectId(managerId) })
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map((d) => ({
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
    createdAt: d.createdAt.toISOString(),
  }));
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
    createdAt: d.createdAt.toISOString(),
  };
}

export async function updateBookingStatus(
  id: string,
  bookingStatus: string,
): Promise<BookingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const d = await db
    .collection<BookingDoc>(BOOKINGS_COLLECTION)
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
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
  managerId: string,
  filters: {
    status?: string;
    paymentStatus?: string;
    q?: string;
    dateFrom?: string;
    dateTo?: string;
    page: number;
    limit: number;
  },
): Promise<{
  items: EnrichedManagerBooking[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const query: Record<string, unknown> = { managerId };
  if (filters.status) query.status = filters.status;
  if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
  if (filters.q) {
    query.$or = [
      { packageTitle: { $regex: filters.q, $options: "i" } },
      { customerName: { $regex: filters.q, $options: "i" } },
      { customerEmail: { $regex: filters.q, $options: "i" } },
      { eventLocation: { $regex: filters.q, $options: "i" } },
    ];
  }
  if (filters.dateFrom || filters.dateTo) {
    const dateFilter: Record<string, string> = {};
    if (filters.dateFrom) dateFilter.$gte = filters.dateFrom;
    if (filters.dateTo) dateFilter.$lte = filters.dateTo;
    query.eventDate = dateFilter;
  }

  const skip = (filters.page - 1) * filters.limit;
  const [docs, total] = await Promise.all([
    db
      .collection("bookings")
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(filters.limit)
      .toArray(),
    db.collection("bookings").countDocuments(query),
  ]);

  const records: BookingRecord[] = docs.map((doc) => ({
    id: doc._id.toString(),
    bookingRef: typeof doc.bookingRef === "string" ? doc.bookingRef : doc._id.toString(),
    packageId: typeof doc.packageId === "string" ? doc.packageId : "",
    packageSnapshot:
      doc.packageSnapshot && typeof doc.packageSnapshot === "object"
        ? (doc.packageSnapshot as BookingPackageSnapshot)
        : {
            name: typeof doc.packageTitle === "string" ? doc.packageTitle : "",
            pricePerPerson: typeof doc.pricePerGuest === "number" ? doc.pricePerGuest : 0,
            currency: "usd",
            minGuestCount: 10,
            servingStyle: typeof doc.servingStyle === "string" ? doc.servingStyle : "Buffet",
          },
    managerId: typeof doc.managerId === "string" ? doc.managerId : "",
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
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : new Date().toISOString(),
    updatedAt:
      doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : new Date().toISOString(),
  }));

  const items = await enrichBookingsWithCustomers(records);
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
): Promise<BookingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const $set: Record<string, unknown> = { status, updatedAt: new Date() };
  if (reason) $set.rejectionReason = reason;

  const updated = await db
    .collection("bookings")
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set },
      { returnDocument: "after" },
    );
  if (!updated) return null;
  return findBookingById(id);
}
