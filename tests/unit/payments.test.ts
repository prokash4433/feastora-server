import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it, before } from "node:test";

/**
 * Unit tests for the payment module's pure logic — no Stripe, no MongoDB,
 * no network. Run with: `npm test`
 *
 * Covered here (see tests/README.md for the live Stripe checklist):
 *  - Stripe webhook signature verification (valid / tampered / stale / absent)
 *  - minor-unit money conversion and currency validation
 *  - checkout input validation (only `bookingId` is ever accepted)
 *  - rate limiter window behaviour
 */

import { AppError } from "../../src/utils/app-error.js";
import type * as RateLimitModule from "../../src/middlewares/rate-limit.js";
import type * as PaymentConfig from "../../src/config/payment.js";
import type * as StripeModule from "../../src/modules/payments/stripe.service.js";
import type * as ValidationModule from "../../src/modules/payments/payments.validation.js";

const WEBHOOK_SECRET = "whsec_test_secret_for_unit_tests";

describe("Stripe webhook signature verification", () => {
  let verifyStripeWebhookSignature: typeof StripeModule.verifyStripeWebhookSignature;

  before(async () => {
    // The module reads the secret from the environment at import time.
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    const stripe = await import("../../src/modules/payments/stripe.service.js");
    verifyStripeWebhookSignature = stripe.verifyStripeWebhookSignature;
  });

  const payload = JSON.stringify({
    id: "evt_test_1",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_1" } },
  });

  function sign(
    body: string,
    secret = WEBHOOK_SECRET,
    timestamp = Math.floor(Date.now() / 1000),
  ) {
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}.${body}`, "utf8")
      .digest("hex");
    return `t=${timestamp},v1=${signature}`;
  }

  it("accepts a correctly signed payload", () => {
    const event = verifyStripeWebhookSignature(payload, sign(payload));
    assert.equal(event.id, "evt_test_1");
    assert.equal(event.type, "checkout.session.completed");
  });

  it("rejects a missing signature header", () => {
    assert.throws(
      () => verifyStripeWebhookSignature(payload, undefined),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "MISSING_SIGNATURE",
    );
  });

  it("rejects a signature made with the wrong secret", () => {
    const header = sign(payload, "whsec_wrong");
    assert.throws(
      () => verifyStripeWebhookSignature(payload, header),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "INVALID_SIGNATURE",
    );
  });

  it("rejects a tampered body (signature no longer matches)", () => {
    const header = sign(payload);
    const tampered = payload.replace("cs_test_1", "cs_test_2");
    assert.throws(
      () => verifyStripeWebhookSignature(tampered, header),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "INVALID_SIGNATURE",
    );
  });

  it("rejects a replay outside the tolerance window", () => {
    const staleTimestamp = Math.floor(Date.now() / 1000) - 3_600;
    const header = sign(payload, WEBHOOK_SECRET, staleTimestamp);
    assert.throws(
      () => verifyStripeWebhookSignature(payload, header),
      (err: unknown) =>
        err instanceof AppError && err.statusCode === 400 && err.code === "STALE_WEBHOOK",
    );
  });

  it("rejects a malformed signature header", () => {
    assert.throws(
      () => verifyStripeWebhookSignature(payload, "garbage"),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "INVALID_SIGNATURE",
    );
  });

  it("rejects a payload that is not a Stripe event", () => {
    const body = JSON.stringify({ hello: "world" });
    assert.throws(
      () => verifyStripeWebhookSignature(body, sign(body)),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "INVALID_WEBHOOK_PAYLOAD",
    );
  });
});

describe("currency & minor units", () => {
  let toMinorUnits: (currency: string, amount: number) => number;
  let fromMinorUnits: (currency: string, amountMinor: number) => number;
  let normalizeCurrency: (raw: string | null | undefined) => string;
  let assertChargeable: (currency: string, amountMinor: number) => void;

  before(async () => {
    const payment = await import("../../src/config/payment.js");
    toMinorUnits = payment.toMinorUnits;
    fromMinorUnits = payment.fromMinorUnits;
    normalizeCurrency = payment.normalizeCurrency;
    assertChargeable = payment.assertChargeable;
  });

  it("converts two-decimal currencies to integer minor units", () => {
    assert.equal(toMinorUnits("BDT", 25_000), 2_500_000);
    assert.equal(toMinorUnits("USD", 12.34), 1234);
    assert.equal(toMinorUnits("BDT", 0.5), 50);
  });

  it("converts zero-decimal currencies without multiplying by 100", () => {
    assert.equal(toMinorUnits("JPY", 5_000), 5_000);
  });

  it("rounds floats instead of producing fractional minor units", () => {
    assert.equal(toMinorUnits("BDT", 10.999), 1100);
    assert.ok(Number.isInteger(toMinorUnits("BDT", 33.333)));
  });

  it("round-trips minor → major → minor", () => {
    assert.equal(fromMinorUnits("BDT", 2_500_000), 25_000);
    assert.equal(toMinorUnits("USD", fromMinorUnits("USD", 999)), 999);
  });

  it("normalises and validates currency codes", () => {
    assert.equal(normalizeCurrency("bdt"), "BDT");
    assert.equal(normalizeCurrency(" usd "), "USD");
    assert.throws(
      () => normalizeCurrency("taka"),
      (err: unknown) => err instanceof AppError,
    );
    assert.throws(
      () => normalizeCurrency("BD"),
      (err: unknown) => err instanceof AppError,
    );
    assert.throws(
      () => normalizeCurrency(undefined),
      (err: unknown) => err instanceof AppError,
    );
  });

  it("refuses non-positive or non-integer charge amounts", () => {
    assert.throws(
      () => assertChargeable("BDT", 0),
      (err: unknown) => err instanceof AppError && err.code === "INVALID_AMOUNT",
    );
    assert.throws(
      () => assertChargeable("BDT", -100),
      (err: unknown) => err instanceof AppError && err.code === "INVALID_AMOUNT",
    );
    assert.throws(
      () => assertChargeable("BDT", 12.5),
      (err: unknown) => err instanceof AppError && err.code === "INVALID_AMOUNT",
    );
    // A valid charge does not throw.
    assert.doesNotThrow(() => assertChargeable("BDT", 2_500_000));
  });
});

describe("checkout input validation", () => {
  let checkoutSchema: typeof ValidationModule.checkoutSchema;
  let paymentHistoryQuerySchema: typeof ValidationModule.paymentHistoryQuerySchema;

  before(async () => {
    const validation = await import("../../src/modules/payments/payments.validation.js");
    checkoutSchema = validation.checkoutSchema;
    paymentHistoryQuerySchema = validation.paymentHistoryQuerySchema;
  });

  it("accepts a well-formed booking id", () => {
    const parsed = checkoutSchema.parse({ bookingId: "65f1c0de1a2b3c4d5e6f7a8b" });
    assert.equal(parsed.bookingId, "65f1c0de1a2b3c4d5e6f7a8b");
  });

  it("rejects a malformed booking id", () => {
    assert.throws(() => checkoutSchema.parse({ bookingId: "not-an-id" }));
    assert.throws(() => checkoutSchema.parse({}));
  });

  it("never reads a price or total sent by the client", () => {
    // Extra keys are stripped: a tampered `amount`/`totalAmount` in the body
    // cannot survive validation and can therefore never reach the service.
    const parsed = checkoutSchema.parse({
      bookingId: "65f1c0de1a2b3c4d5e6f7a8b",
      amount: 1,
      totalAmount: 1,
      currency: "usd",
      pricePerPerson: 0,
    });
    assert.deepEqual(Object.keys(parsed), ["bookingId"]);
  });

  it("clamps history pagination", () => {
    assert.equal(paymentHistoryQuerySchema.parse({}).page, 1);
    assert.equal(paymentHistoryQuerySchema.parse({ limit: "10" }).limit, 10);
    assert.throws(() => paymentHistoryQuerySchema.parse({ limit: "500" }));
    assert.throws(() => paymentHistoryQuerySchema.parse({ page: "0" }));
  });
});

describe("rate limiter", () => {
  let rateLimit: typeof RateLimitModule.rateLimit;
  let resetRateLimits: typeof RateLimitModule.resetRateLimits;

  before(async () => {
    const rl = await import("../../src/middlewares/rate-limit.js");
    rateLimit = rl.rateLimit;
    resetRateLimits = rl.resetRateLimits;
  });

  function fakeRequest(ip = "127.0.0.1") {
    return { ip, user: { id: "user-1" } } as never;
  }

  it("allows requests under the limit and blocks over the limit", () => {
    resetRateLimits();
    const middleware = rateLimit({ windowMs: 60_000, max: 3, keyPrefix: "test" });
    const outcomes: string[] = [];

    for (let i = 0; i < 4; i += 1) {
      middleware(fakeRequest(), {} as never, (err?: unknown) => {
        outcomes.push(err ? "blocked" : "allowed");
      });
    }

    assert.deepEqual(outcomes, ["allowed", "allowed", "allowed", "blocked"]);
  });

  it("keeps separate counters per user", () => {
    resetRateLimits();
    const middleware = rateLimit({ windowMs: 60_000, max: 1, keyPrefix: "test-users" });
    let firstBlocked = false;
    let secondBlocked = false;

    middleware(fakeRequest(), {} as never, (err?: unknown) => {
      firstBlocked = Boolean(err);
    });
    middleware(
      { ip: "127.0.0.1", user: { id: "user-2" } } as never,
      {} as never,
      (err?: unknown) => {
        secondBlocked = Boolean(err);
      },
    );

    assert.equal(firstBlocked, false);
    assert.equal(secondBlocked, false);
  });
});

describe("hosted checkout line description", () => {
  let buildLineDescription: typeof StripeModule.buildLineDescription;

  before(async () => {
    process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test_unit";
    const stripe = await import("../../src/modules/payments/stripe.service.js");
    buildLineDescription = stripe.buildLineDescription;
  });

  it("shows booking ref, event date, guests, per-person price and venue", () => {
    const line = buildLineDescription({
      bookingRef: "FST-261227-5F95EF",
      eventDate: "2027-01-14",
      eventLocation: "Gulshan Club, Dhaka",
      guestCount: 150,
      pricePerPerson: 2500,
      currency: "BDT",
    });
    assert.match(line, /FST-261227-5F95EF/);
    assert.match(line, /2027-01-14/);
    assert.match(line, /150 guests/);
    assert.match(line, /৳2,500 per person/);
    assert.match(line, /Gulshan Club, Dhaka/);
  });

  it("omits facts that are missing instead of printing placeholders", () => {
    const line = buildLineDescription({ currency: "BDT" });
    assert.equal(line, "");
    assert.doesNotMatch(line, /undefined|null|NaN|·/);
  });

  it("is plain text capped at Stripe's 500-char product limit", () => {
    const line = buildLineDescription({
      eventLocation: "x".repeat(600),
      currency: "BDT",
    });
    assert.ok(line.length <= 500, `length=${line.length}`);
    assert.doesNotMatch(line, /[<>]/, "no HTML markup");
  });
});

describe("payable booking statuses (Pay After Service Completion)", () => {
  let isPayableBookingStatus: typeof PaymentConfig.isPayableBookingStatus;

  before(async () => {
    const paymentConfig = await import("../../src/config/payment.js");
    isPayableBookingStatus = paymentConfig.isPayableBookingStatus;
  });

  it("opens checkout only once the manager marks the event Completed", () => {
    assert.equal(isPayableBookingStatus("Completed"), true);
  });

  it("keeps every pre-delivery and dead booking locked", () => {
    for (const status of [
      "Pending",
      "Confirmed",
      "Preparation",
      "In Progress",
      "Rejected",
      "Cancelled",
      "Paid",
      "",
      null,
      undefined,
    ]) {
      assert.equal(isPayableBookingStatus(status), false, String(status));
    }
  });
});
