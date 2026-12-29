/**
 * End-to-end checkout setup — walks the SAME path a customer does:
 *
 *   1. sign up (or sign in) a test customer through Better Auth
 *   2. insert a synthetic `Completed` booking owned by that customer
 *   3. call the real HTTP endpoint `POST /api/v1/payments/create-checkout-session`
 *      with the customer's JWT — the exact call the Pay Now button makes
 *   4. print the Stripe-hosted checkout URL for the browser payment step
 *
 * Run:  npx tsx scripts/payments-e2e-setup.ts
 *
 * The booking is tagged with a distinctive bookingRef so a later cleanup
 * pass (or the operator) can find and remove it.
 */
import { ObjectId } from "mongodb";
import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";

const API = process.env.API_BASE_URL ?? "http://localhost:5000/api/v1";
const APP = process.env.APP_URL ?? "http://localhost:3000";

const EMAIL = "e2e-customer@feastora.test";
const PASSWORD = "E2ePayTest!2026";

const PRICE_PER_PERSON = 2500;
const GUESTS = 12;
const TOTAL = PRICE_PER_PERSON * GUESTS;

async function json(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

async function authSignupOrSignin(): Promise<{ token: string; userId: string; role: string }> {
  // Better Auth's CSRF guard rejects requests without an Origin header.
  const headers = { "Content-Type": "application/json", Origin: APP };
  const signUp = await fetch(`${APP}/api/auth/sign-up/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "E2E Test Customer", email: EMAIL, password: PASSWORD }),
  });
  let body = await json(signUp);
  // Session cookie from whichever call succeeded (the API needs it to mint a JWT).
  let cookieHeader = signUp.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  // `already exists` → fall back to sign-in so the script is re-runnable.
  if (!signUp.ok) {
    const signIn = await fetch(`${APP}/api/auth/sign-in/email`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    body = await json(signIn);
    if (!signIn.ok) {
      throw new Error(`auth failed: ${JSON.stringify(body)}`);
    }
    cookieHeader = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    console.log(`[auth] signed in existing test customer ${EMAIL}`);
  } else {
    console.log(`[auth] signed up test customer ${EMAIL}`);
  }

  // The auth body carries a SESSION token; the Express API wants the JWT
  // minted for that session — the same exchange jwt-cache.ts performs.
  const tokenRes = await fetch(`${APP}/api/auth/token`, {
    headers: { Origin: APP, ...(cookieHeader ? { Cookie: cookieHeader } : {}) },
    cache: "no-store",
  });
  const tokenBody = await json(tokenRes);
  const token = typeof tokenBody.token === "string" ? tokenBody.token : "";
  if (!tokenRes.ok || !token) {
    throw new Error(
      `no JWT from /api/auth/token: HTTP ${tokenRes.status} ${JSON.stringify(tokenBody).slice(0, 300)}`,
    );
  }

  const authUser = body.user as Record<string, unknown> | undefined;
  const userId = String(authUser?.id ?? "");
  if (!userId) {
    throw new Error(`no user id in auth response: ${JSON.stringify(body).slice(0, 300)}`);
  }
  return { token, userId, role: String(authUser?.role ?? "customer") };
}

async function main(): Promise<void> {
  const { token, userId: customerId, role } = await authSignupOrSignin();
  console.log(`[auth] customer id=${customerId} role=${role}`);

  await connectToMongoDB();
  try {
    const bookingRef = `E2E-${Date.now().toString(36).toUpperCase()}`;
    const bookingId = new ObjectId();
    const now = new Date();

    await db.collection("bookings").insertOne({
      _id: bookingId,
      bookingRef,
      customerId,
      customerName: "E2E Test Customer",
      customerEmail: EMAIL,
      managerId: new ObjectId(),
      packageId: new ObjectId(),
      packageSnapshot: {
        name: "E2E Catering Package",
        pricePerPerson: PRICE_PER_PERSON,
        currency: "BDT",
        minGuestCount: 10,
        categoryName: "E2E",
      },
      eventDate: "2027-02-20",
      eventLocation: "E2E Venue, Dhaka",
      eventType: "Wedding",
      guestCount: GUESTS,
      specialInstructions: "e2e-pay-after-completion",
      totalAmount: TOTAL,
      currency: "BDT",
      bookingStatus: "Completed",
      paymentStatus: "Unpaid",
      createdAt: now,
      updatedAt: now,
    } as never);
    console.log(`[setup] Completed booking ${bookingRef} (${bookingId}) inserted — ${TOTAL} BDT`);

    // The exact HTTP call the Pay Now button makes.
    const res = await fetch(`${API}/payments/create-checkout-session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ bookingId: bookingId.toString() }),
    });
    const body = await json(res);
    if (!res.ok) {
      console.log(`[checkout] HTTP ${res.status}: ${JSON.stringify(body)}`);
      throw new Error("create-checkout-session failed");
    }
    const data = body.data as Record<string, unknown>;
    console.log(`[checkout] HTTP ${res.status} — transactionId=${String(data.transactionId)} amount=${String(data.amount)} ${String(data.currency)} reused=${String(data.reused)}`);
    console.log(`[checkout] bookingId=${bookingId.toString()}`);
    console.log(`CHECKOUT_URL=${String(data.url)}`);

    // Persist the hand-off for the verification step.
    await db.collection("e2e_state").updateOne(
      { name: "checkout" },
      {
        $set: {
          bookingId: bookingId.toString(),
          bookingRef,
          customerId,
          email: EMAIL,
          sessionId: String(data.sessionId),
          transactionId: String(data.transactionId),
          amount: Number(data.amount),
          updatedAt: new Date(),
        },
      },
      { upsert: true },
    );
    console.log("[setup] state saved to e2e_state collection");
  } finally {
    await disconnectFromMongoDB();
  }
}

await main();
