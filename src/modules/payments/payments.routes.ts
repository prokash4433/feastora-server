import { Router } from "express";
import { requireAuth } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/authorize.js";
import { notImplemented } from "../../utils/not-implemented.js";
import {
  checkoutHandler,
  managerPaymentsHandler,
  stripeWebhookHandler,
} from "./payments.controller.js";

export const paymentsRouter: Router = Router();

// Customer checkout + history (FR-081–FR-086, FR-052)
paymentsRouter.post("/payments/checkout", requireAuth, checkoutHandler);
paymentsRouter.get(
  "/payments/me",
  notImplemented("GET", "/payments/me", "planned in Stage 5"),
);

// Manager revenue view, payment history & pending payment tracking (FR-068)
paymentsRouter.get(
  "/payments/manager",
  requireAuth,
  requireRole("manager", "admin"),
  managerPaymentsHandler,
);

// Admin transactions (FR-076)
paymentsRouter.get("/payments", notImplemented("GET", "/payments", "planned in Stage 5"));

// Stripe webhook — server-to-server, signature-verified (FR-084)
paymentsRouter.post("/payments/webhook", stripeWebhookHandler);
