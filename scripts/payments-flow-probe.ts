/**
 * Payments flow probe — exercises the REAL service layer against the REAL
 * MongoDB (no HTTP, no Stripe keys) using a synthetic booking that is
 * deleted again at the end.
 *
 * Run:  npx tsx scripts/payments-flow-probe.ts
 *
 * Verifies the parts of Pay-After-Service-Completion that do not need
 * Stripe credentials:
 *   1. ownership — a different customer cannot touch the booking
 *   2. eligibility — checkout refuses anything but `Completed`; `Pending`,
 *      `Confirmed`, `Preparation` and `In Progress` answer
 *      `BOOKING_NOT_COMPLETED` (nothing is charged before delivery)
 *   3. duplicate gate — an already-paid booking refuses a second charge
 *   4. server-side amount — the ledger row carries pricePerPerson × guests
 *   5. Stripe step — with no key the flow answers 503
 *      PAYMENTS_NOT_CONFIGURED; with test keys in `.env` it creates a real
 *      test-mode Checkout Session and hands back its hosted URL (never a
 *      charge — nothing is paid until someone completes that page)
 *   6. payment state endpoint — canPay/reason reflect MongoDB, not the URL
 */
import { ObjectId } from "mongodb";
import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
import { AppError } from "../src/utils/app-error.js";
import type { SessionUser } from "../src/types/index.js";
import {
  getBookingPaymentState,
  initiateCheckout,
} from "../src/modules/payments/payments.service.js";
import { findPaymentBySessionId } from "../src/modules/payments/payments.repository.js";

/** True when `.env` carries a Stripe key (the probe then uses the real API). */
const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);

const BOOKINGS = "bookings";
const PAYMENTS = "payments";

const PRICE_PER_PERSON = 2500;
const GUESTS = 10;
const TOTAL = PRICE_PER_PERSON * GUESTS; // 25 000

const owner: SessionUser = {
  id: "probe_customer_owner",
  name: "Probe Owner",
  email: "probe-owner@example.com",
  role: "customer",
};
const stranger: SessionUser = {
  id: "probe_customer_stranger",
  name: "Probe Stranger",
  email: "probe-stranger@example.com",
  role: "customer",
};

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function expectError(
  label: string,
  run: () => Promise<unknown>,
  statusCode: number,
  code?: string,
): Promise<void> {
  try {
    await run();
    check(label, false, "expected an error but the call succeeded");
  } catch (error) {
    const appError = error instanceof AppError ? error : null;
    const codeOk = code ? appError?.code === code : true;
    check(
      label,
      Boolean(appError) && appError?.statusCode === statusCode && codeOk,
      appError
        ? `${appError.statusCode} ${appError.code}: ${appError.message}`
        : `unexpected error: ${String(error)}`,
    );
  }
}

async function main(): Promise<void> {
  await connectToMongoDB();

  const now = new Date();
  const bookingId = new ObjectId();
  const bookingRef = `PRB-${Date.now().toString(36).toUpperCase()}`;

  const bookingDoc = {
    _id: bookingId,
    bookingRef,
    customerId: owner.id,
    customerName: owner.name,
    customerEmail: owner.email,
    managerId: new ObjectId(),
    packageId: new ObjectId(),
    packageSnapshot: {
      name: "Probe Catering Package",
      pricePerPerson: PRICE_PER_PERSON,
      currency: "BDT",
      minGuestCount: 10,
      categoryName: "Probe",
    },
    eventDate: "2027-01-15",
    eventLocation: "Probe Venue, Dhaka",
    eventType: "Wedding",
    guestCount: GUESTS,
    specialInstructions: "probe-only",
    totalAmount: TOTAL,
    currency: "BDT",
    bookingStatus: "Pending",
    paymentStatus: "Unpaid",
    createdAt: now,
    updatedAt: now,
  };

  try {
    console.log("\n[setup] inserting synthetic booking");
    await db.collection(BOOKINGS).insertOne(bookingDoc);
    const id = bookingId.toString();

    // 1. Ownership -------------------------------------------------------
    await expectError(
      "stranger cannot start checkout for someone else's booking",
      () => initiateCheckout(stranger, { bookingId: id }),
      403,
    );
    await expectError(
      "stranger cannot read the booking's payment state",
      () => getBookingPaymentState(stranger, id),
      403,
    );

    // 2. Eligibility: Pay After Service Completion -------------------------
    await expectError(
      "Pending booking cannot be paid (service not delivered)",
      () => initiateCheckout(owner, { bookingId: id }),
      409,
      "BOOKING_NOT_COMPLETED",
    );

    let state = await getBookingPaymentState(owner, id);
    check(
      "state endpoint reports canPay=false while Pending",
      state.canPay === false && state.reason === "BOOKING_NOT_COMPLETED",
      `reason=${state.reason}`,
    );

    // 3. Confirmed (manager accepted) → STILL not payable -----------------
    await db
      .collection(BOOKINGS)
      .updateOne({ _id: bookingId }, { $set: { bookingStatus: "Confirmed" } });

    await expectError(
      "Confirmed booking cannot be paid (event not delivered yet)",
      () => initiateCheckout(owner, { bookingId: id }),
      409,
      "BOOKING_NOT_COMPLETED",
    );

    state = await getBookingPaymentState(owner, id);
    check(
      "state endpoint keeps canPay=false while only Confirmed",
      state.canPay === false && state.reason === "BOOKING_NOT_COMPLETED",
      `reason=${state.reason}`,
    );

    // Same for the rest of the pre-delivery workflow.
    for (const status of ["Preparation", "In Progress"]) {
      await db
        .collection(BOOKINGS)
        .updateOne({ _id: bookingId }, { $set: { bookingStatus: status } });
      await expectError(
        `${status} booking still cannot be paid`,
        () => initiateCheckout(owner, { bookingId: id }),
        409,
        "BOOKING_NOT_COMPLETED",
      );
    }

    // 4. Completed → the Pay button unlocks and the flow runs to Stripe ----
    await db
      .collection(BOOKINGS)
      .updateOne({ _id: bookingId }, { $set: { bookingStatus: "Completed" } });

    state = await getBookingPaymentState(owner, id);
    check(
      "state endpoint reports canPay=true once Completed",
      state.canPay === true && state.reason === null,
      `reason=${String(state.reason)}`,
    );

    // The Stripe step. Unconfigured → a clear 503 (never a silent success);
    // configured with test keys → a REAL test-mode Checkout Session, whose
    // hosted URL this probe prints. Either way an attempt row is written
    // first, and that row is what the ledger checks below inspect.
    const expectedAttemptStatus = stripeConfigured ? "Pending" : "Failed";
    if (stripeConfigured) {
      const checkout = await initiateCheckout(owner, { bookingId: id });
      check(
        "checkout returns Stripe's hosted payment page URL",
        /^https:\/\/checkout\.stripe\.com\//.test(checkout.url),
        checkout.url.slice(0, 70),
      );
      check(
        "checkout reports the server-computed amount and currency",
        checkout.amount === TOTAL && checkout.currency === "BDT",
        `amount=${checkout.amount} ${checkout.currency}`,
      );
      console.log(`  INFO  test-mode checkout URL: ${checkout.url}`);
    } else {
      await expectError(
        "checkout reaches Stripe and answers 503 PAYMENTS_NOT_CONFIGURED",
        () => initiateCheckout(owner, { bookingId: id }),
        503,
        "PAYMENTS_NOT_CONFIGURED",
      );
    }

    {
      // The ledger row must exist with the SERVER-computed amount.
      const attempt = await db
        .collection(PAYMENTS)
        .find({ bookingId: id })
        .sort({ createdAt: -1 })
        .limit(1)
        .toArray();
      const row = attempt[0] as
        | {
            amount?: number;
            amountMinor?: number;
            currency?: string;
            status?: string;
            transactionId?: string;
            managerName?: string;
            guestCount?: number;
            pricePerPerson?: number;
          }
        | undefined;
      check("a payment attempt row was written", Boolean(row));
      check(
        "ledger amount = pricePerPerson × guestCount (server-side)",
        row?.amount === TOTAL,
        `amount=${String(row?.amount)} expected=${TOTAL}`,
      );
      check(
        "ledger amountMinor = integer minor units",
        row?.amountMinor === TOTAL * 100,
        `amountMinor=${String(row?.amountMinor)} expected=${TOTAL * 100}`,
      );
      check(
        "currency taken from the booking",
        row?.currency === "BDT",
        `currency=${String(row?.currency)}`,
      );
      check(
        `attempt row is ${expectedAttemptStatus} after the Stripe step`,
        row?.status === expectedAttemptStatus,
        `status=${String(row?.status)}`,
      );
      check(
        "app-level transaction id generated (FR-083)",
        typeof row?.transactionId === "string" && row.transactionId.startsWith("TXN-"),
        `transactionId=${String(row?.transactionId)}`,
      );
      // New fields snapshotted for the receipt: guest count + per-person price.
      check(
        "ledger row snapshots guestCount and pricePerPerson",
        row?.guestCount === GUESTS && row?.pricePerPerson === PRICE_PER_PERSON,
        `guestCount=${String(row?.guestCount)} pricePerPerson=${String(row?.pricePerPerson)}`,
      );
    }

    // 5. Duplicate gate: mark Paid as if the webhook had verified it ------
    await db
      .collection(BOOKINGS)
      .updateOne({ _id: bookingId }, { $set: { paymentStatus: "Paid" } });
    await db.collection(PAYMENTS).updateOne(
      { bookingId: id, status: { $in: ["Pending", "Failed"] } },
      { $set: { status: "Paid", paidAt: new Date() } },
    );

    await expectError(
      "already-paid booking refuses a second checkout",
      () => initiateCheckout(owner, { bookingId: id }),
      409,
      "ALREADY_PAID",
    );

    state = await getBookingPaymentState(owner, id);
    check(
      "state endpoint reports ALREADY_PAID after verification",
      state.canPay === false && state.reason === "ALREADY_PAID",
      `reason=${state.reason}`,
    );
    check(
      "state endpoint returns the paid transaction",
      state.payment?.status === "Paid",
      `payment=${String(state.payment?.status)}`,
    );

    // 6. Unknown booking -------------------------------------------------
    await expectError(
      "unknown booking id answers 404",
      () => initiateCheckout(owner, { bookingId: new ObjectId().toString() }),
      404,
      "BOOKING_NOT_FOUND",
    );

    // 7. A session id that belongs to another booking is rejected ---------
    const foreignSession = "cs_probe_foreign_session";
    await db.collection(PAYMENTS).insertOne({
      transactionId: "TXN-PROBE-FOREIGN",
      bookingId: new ObjectId().toString(),
      customerId: stranger.id,
      customerName: stranger.name,
      customerEmail: stranger.email,
      managerId: "",
      managerName: "",
      packageId: "",
      packageTitle: "Foreign",
      amount: 1,
      amountMinor: 100,
      currency: "BDT",
      status: "Pending",
      provider: "stripe",
      paymentMethod: "card",
      stripeSessionId: foreignSession,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expectError(
      "session_id from another booking is rejected (SESSION_BOOKING_MISMATCH)",
      () => getBookingPaymentState(owner, id, foreignSession),
      400,
      "SESSION_BOOKING_MISMATCH",
    );
    const lookedUp = await findPaymentBySessionId(foreignSession);
    check(
      "session lookup returns the right row",
      Boolean(lookedUp) && lookedUp?.transactionId === "TXN-PROBE-FOREIGN",
      `transactionId=${String(lookedUp?.transactionId)}`,
    );
  } finally {
    console.log("\n[cleanup] removing probe documents");
    const bookingFilter = { _id: bookingId };
    const paymentsFilter = {
      $or: [
        { bookingId: bookingId.toString() },
        { transactionId: "TXN-PROBE-FOREIGN" },
        { stripeSessionId: "cs_probe_foreign_session" },
      ],
    };
    const [b, p] = await Promise.all([
      db.collection(BOOKINGS).deleteOne(bookingFilter),
      db.collection(PAYMENTS).deleteMany(paymentsFilter),
    ]);
    console.log(
      `[cleanup] bookings deleted=${b.deletedCount}, payments deleted=${p.deletedCount}`,
    );
    await disconnectFromMongoDB();
  }

  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("probe crashed:", error);
  process.exitCode = 1;
});
