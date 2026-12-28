import { db } from "../config/database.js";

/**
 * Ensure MongoDB indexes exist for manager dashboard queries,
 * package catalog, bookings, payments, and users.
 *
 * Every call is independent: a failure on one index (e.g. a unique index
 * that cannot be built because legacy documents violate it) is logged by
 * `server.ts` and never prevents the others from being created.
 */
export async function ensureIndexes(): Promise<void> {
  await Promise.all([
    db.collection("packages").createIndex({ managerId: 1, createdAt: -1 }),
    db.collection("packages").createIndex({ category: 1, isActive: 1 }),
    db.collection("bookings").createIndex({ managerId: 1, status: 1, createdAt: -1 }),
    db.collection("bookings").createIndex({ customerId: 1, createdAt: -1 }),
    db.collection("bookings").createIndex({ managerId: 1, paymentStatus: 1 }),
    db.collection("bookings").createIndex({ bookingStatus: 1, paymentStatus: 1 }),
    db.collection("payments").createIndex({ managerId: 1, status: 1, createdAt: -1 }),
    // One Stripe session id per attempt — the webhook looks payments up by it.
    ensureSparseUniqueIndex("stripeSessionId"),
    db.collection("payments").createIndex({ bookingId: 1, createdAt: -1 }),
    db.collection("payments").createIndex({ customerId: 1, createdAt: -1 }),
    db.collection("payments").createIndex({ status: 1, createdAt: -1 }),
    // App-level transaction id (FR-083) — unique across every payment attempt.
    ensureSparseUniqueIndex("transactionId"),
    // Duplicate-payment guard #1: at most ONE in-flight (Pending) checkout
    // attempt per booking. Two simultaneous "Pay Now" clicks race on this
    // index — the loser receives E11000 and reuses the winner's session.
    db.collection("payments").createIndex(
      { bookingId: 1 },
      {
        unique: true,
        partialFilterExpression: { status: "Pending" },
        name: "uniq_booking_pending_attempt",
      },
    ),
    // Duplicate-payment guard #2: at most ONE successful (Paid) transaction
    // per booking, enforced by MongoDB itself even under concurrent webhooks.
    db.collection("payments").createIndex(
      { bookingId: 1 },
      {
        unique: true,
        partialFilterExpression: { status: "Paid" },
        name: "uniq_booking_paid",
      },
    ),
  ]);
}

/**
 * Create a `unique + sparse` single-field index on `payments`, repairing a
 * mismatched definition left by an earlier boot.
 *
 * MongoDB reports IndexKeySpecsConflict (code 86) when the auto-generated
 * name is already taken by an index over the same key with different
 * options (e.g. created before `unique`/`sparse` was added). Dropping the
 * legacy definition and recreating it is safe: the legacy index already
 * proved the existing data satisfies uniqueness, and `sparse` only relaxes
 * the constraint for documents that do not carry the field at all.
 */
async function ensureSparseUniqueIndex(field: string): Promise<void> {
  const collection = db.collection("payments");
  const spec = { [field]: 1 } as Record<string, 1>;
  const options = { unique: true, sparse: true };
  try {
    await collection.createIndex(spec, options);
  } catch (error) {
    const code = (error as { code?: number } | null)?.code;
    if (code !== 86) throw error;
    await collection.dropIndex(`${field}_1`);
    await collection.createIndex(spec, options);
  }
}
