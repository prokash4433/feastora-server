import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * Payment endpoints (Stripe — decision OPEN-01) —
 * feastora-docs/api-documentation.md §3.5.
 * Mounted at `/api/v1` (see app.ts).
 *
 * Replace each 501 stub with routes → controller → service → `stripe.service.ts`
 * when Stages 3–5 land (FR-052, FR-068, FR-081–FR-086). The webhook needs
 * the raw body (signature verification) and fulfilment is idempotent; amounts
 * always come from the booking in the database, never from the client (FR-086).
 */
export const paymentsRouter: Router = Router();

// Customer checkout + history (FR-081–FR-086, FR-052)
paymentsRouter.post(
  "/payments/checkout",
  notImplemented("POST", "/payments/checkout", "planned in Stage 5"),
);
paymentsRouter.get(
  "/payments/me",
  notImplemented("GET", "/payments/me", "planned in Stage 5"),
);

// Manager revenue view (FR-068)
paymentsRouter.get(
  "/payments/manager",
  notImplemented("GET", "/payments/manager", "planned in Stage 5"),
);

// Admin transactions (FR-076)
paymentsRouter.get("/payments", notImplemented("GET", "/payments", "planned in Stage 5"));

// Stripe webhook — server-to-server, signature-verified (FR-084)
paymentsRouter.post(
  "/payments/webhook",
  notImplemented("POST", "/payments/webhook", "planned in Stage 5"),
);
