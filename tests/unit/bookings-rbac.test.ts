import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request, RequestHandler, Response } from "express";

/**
 * Manager vs Admin booking separation (FR-064–FR-067, FR-075, FR-084–FR-086).
 *
 * These are the pure, DB-free parts of the boundary:
 *   - the deny-by-default permission matrix decides which role may reach
 *     which booking route (`requirePermission`);
 *   - status/payment values are validated on the SERVER, never by the UI;
 *   - "Awaiting Payment" is derived server-side from the stored fields.
 *
 * The end-to-end HTTP behaviour (401/403 for the wrong role, manager scoping
 * to their own `managerId`) is covered by the live API run documented in the
 * submission notes — those need a signed JWT from the Next.js JWKS endpoint.
 */

async function loadAuthorize() {
  return import("../../src/middlewares/authorize.js");
}

async function loadRbac() {
  return import("../../src/auth/rbac.js");
}

/** Run a `requirePermission` handler and capture how it answers. */
function runGate(gate: RequestHandler, user?: { id: string; role: string }) {
  const req = { user } as unknown as Request;
  const res = {} as Response;
  return new Promise<{ nextError?: unknown; called: boolean }>((resolve) => {
    let called = false;
    gate(req, res, (err?: unknown) => {
      called = true;
      resolve({ nextError: err, called });
    });
    if (!called) resolve({ called: false });
  });
}

describe("booking permission matrix (deny by default)", () => {
  it("grants the manager-only booking capabilities to the manager role", async () => {
    const { can } = await loadRbac();
    assert.equal(can("manager", "booking:read:managed"), true);
    assert.equal(can("manager", "booking:respond"), true);
    assert.equal(can("manager", "event:update"), true);
  });

  it("keeps the manager-only booking capabilities away from admin and customer", async () => {
    const { can } = await loadRbac();
    for (const role of ["admin", "customer"] as const) {
      assert.equal(can(role, "booking:read:managed"), false, role);
      assert.equal(can(role, "booking:respond"), false, role);
      assert.equal(can(role, "event:update"), false, role);
    }
  });

  it("grants platform-wide booking capabilities to the admin role only", async () => {
    const { can } = await loadRbac();
    assert.equal(can("admin", "booking:read:all"), true);
    assert.equal(can("admin", "booking:manage:all"), true);
    for (const role of ["manager", "customer"] as const) {
      assert.equal(can(role, "booking:read:all"), false, role);
      assert.equal(can(role, "booking:manage:all"), false, role);
    }
  });

  it("never lets a manager or admin mark a booking Paid by capability", async () => {
    const { ROLE_PERMISSIONS } = await loadRbac();
    for (const role of ["customer", "manager", "admin"] as const) {
      assert.equal(
        ROLE_PERMISSIONS[role].some((p) => p.startsWith("payment:manage")),
        false,
        role,
      );
    }
  });
});

describe("requirePermission middleware", () => {
  it("answers 401 when the request is unauthenticated", async () => {
    const { requirePermission } = await loadAuthorize();
    const { called, nextError } = await runGate(
      requirePermission("booking:read:managed"),
    );
    assert.equal(called, true);
    assert.equal((nextError as { statusCode?: number }).statusCode, 401);
  });

  it("answers 403 for a role that does not hold the capability", async () => {
    const { requirePermission } = await loadAuthorize();
    const { called, nextError } = await runGate(
      requirePermission("booking:read:all"),
      { id: "u1", role: "manager" },
    );
    assert.equal(called, true);
    const err = nextError as { statusCode?: number; code?: string };
    assert.equal(err.statusCode, 403);
    assert.equal(err.code, "PERMISSION_DENIED");
  });

  it("refuses a customer on the manager booking capability", async () => {
    const { requirePermission } = await loadAuthorize();
    const { nextError } = await runGate(
      requirePermission("booking:respond"),
      { id: "u2", role: "customer" },
    );
    assert.equal((nextError as { statusCode?: number }).statusCode, 403);
  });

  it("lets the owning capability through without an error", async () => {
    const { requirePermission } = await loadAuthorize();
    const { called, nextError } = await runGate(
      requirePermission("booking:read:managed"),
      { id: "m1", role: "manager" },
    );
    assert.equal(called, true);
    assert.equal(nextError, undefined);
  });

  it("refuses an admin on the manager-only decision capability", async () => {
    const { requirePermission } = await loadAuthorize();
    const { nextError } = await runGate(requirePermission("booking:respond"), {
      id: "a1",
      role: "admin",
    });
    assert.equal((nextError as { statusCode?: number }).statusCode, 403);
  });
});

describe("server-side booking status validation", () => {
  it("accepts only the four manager event-workflow values", async () => {
    const { eventStatusSchema } = await import(
      "../../src/modules/bookings/bookings.validation.js"
    );
    for (const status of ["Confirmed", "Preparation", "In Progress", "Completed"]) {
      assert.equal(eventStatusSchema.parse({ status }).status, status);
    }
    for (const status of ["Paid", "Refunded", "Pending", "Rejected", "Flagged"]) {
      assert.throws(() => eventStatusSchema.parse({ status }), /status/i);
    }
  });

  it("accepts only accept/reject decisions", async () => {
    const { bookingDecisionSchema } = await import(
      "../../src/modules/bookings/bookings.validation.js"
    );
    for (const decision of ["Confirmed", "Rejected", "accept", "reject"]) {
      assert.equal(bookingDecisionSchema.parse({ decision }).decision, decision);
    }
    assert.throws(() => bookingDecisionSchema.parse({ decision: "Paid" }));
  });

  it("never lets a payment status ride along on a booking status change", async () => {
    const { updateBookingStatusSchema } = await import(
      "../../src/modules/admin/admin.validation.js"
    );
    const parsed = updateBookingStatusSchema.parse({
      bookingStatus: "Completed",
      paymentStatus: "Paid",
      adminNotes: "note",
    });
    // zod strips undeclared keys — the handler's explicit guard additionally
    // rejects the request outright, but nothing may ever reach the update.
    assert.equal("paymentStatus" in parsed, false);
    assert.throws(() =>
      updateBookingStatusSchema.parse({ bookingStatus: "Paid" }),
    );
    assert.throws(() =>
      updateBookingStatusSchema.parse({ bookingStatus: "paid" }),
    );
  });

  it("coerces reported-only query strings without turning 'false' into true", async () => {
    const { bookingsQuerySchema } = await import(
      "../../src/modules/admin/admin.validation.js"
    );
    assert.equal(bookingsQuerySchema.parse({ reportedOnly: "false" }).reportedOnly, false);
    assert.equal(bookingsQuerySchema.parse({ reportedOnly: "true" }).reportedOnly, true);
    assert.equal(bookingsQuerySchema.parse({}).reportedOnly, false);
  });

  it("validates the manager list query filters", async () => {
    const { managerBookingsQuerySchema } = await import(
      "../../src/modules/bookings/bookings.validation.js"
    );
    const parsed = managerBookingsQuerySchema.parse({ status: "Pending", page: 2 });
    assert.equal(parsed.status, "Pending");
    assert.equal(parsed.page, 2);
    assert.throws(() => managerBookingsQuerySchema.parse({ status: "Paid" }));
  });
});

describe("Awaiting Payment derivation (FR-085)", () => {
  it("flags a completed booking that was never paid", async () => {
    const { isAwaitingPayment } = await import(
      "../../src/modules/admin/admin.repository.js"
    );
    // Pay After Service Completion: only a `Completed` booking has a due
    // invoice. Everything before delivery is "not payable yet", so it must
    // NOT be reported as awaiting payment.
    assert.equal(isAwaitingPayment("Completed", "Unpaid"), true);
    assert.equal(isAwaitingPayment("Completed", "Pending"), true);
    assert.equal(isAwaitingPayment("Completed", "Failed"), true);
    assert.equal(isAwaitingPayment("Completed", "Refunded"), true);
    assert.equal(isAwaitingPayment("Confirmed", "Unpaid"), false);
    assert.equal(isAwaitingPayment("Preparation", "Unpaid"), false);
    assert.equal(isAwaitingPayment("In Progress", "Unpaid"), false);
  });

  it("does not flag a settled or still-open booking", async () => {
    const { isAwaitingPayment } = await import(
      "../../src/modules/admin/admin.repository.js"
    );
    assert.equal(isAwaitingPayment("Completed", "Paid"), false);
    assert.equal(isAwaitingPayment("Confirmed", "Paid"), false);
    assert.equal(isAwaitingPayment("Pending", "Unpaid"), false);
    assert.equal(isAwaitingPayment("Cancelled", "Unpaid"), false);
    assert.equal(isAwaitingPayment("Rejected", "Unpaid"), false);
    assert.equal(isAwaitingPayment(undefined, "Unpaid"), false);
  });
});
