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
