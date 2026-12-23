import { db } from "../config/database.js";

/**
 * Ensure MongoDB indexes exist for manager dashboard queries,
 * package catalog, bookings, payments, and users.
 */
export async function ensureIndexes(): Promise<void> {
  await Promise.all([
    db.collection("packages").createIndex({ managerId: 1, createdAt: -1 }),
    db.collection("packages").createIndex({ category: 1, isActive: 1 }),
    db.collection("bookings").createIndex({ managerId: 1, status: 1, createdAt: -1 }),
    db.collection("bookings").createIndex({ customerId: 1, createdAt: -1 }),
    db.collection("bookings").createIndex({ managerId: 1, paymentStatus: 1 }),
    db.collection("payments").createIndex({ managerId: 1, status: 1, createdAt: -1 }),
    db.collection("payments").createIndex({ stripeSessionId: 1 }, { sparse: true }),
    db.collection("payments").createIndex({ bookingId: 1 }),
  ]);
}
