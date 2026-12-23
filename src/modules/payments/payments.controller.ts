import type { RequestHandler } from "express";
import { asyncHandler } from "../../utils/async-handler.js";
import { sendSuccess } from "../../utils/api-response.js";
import { AppError } from "../../utils/app-error.js";
import {
  getManagerPayments,
  handleStripeWebhook,
  initiateCheckout,
} from "./payments.service.js";
import {
  checkoutSchema,
  managerPaymentsQuerySchema,
} from "./payments.validation.js";

export const checkoutHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const input = checkoutSchema.parse(req.body);
  const result = await initiateCheckout(req.user.id, req.user.email, input);
  sendSuccess(res, result, "Checkout session created.", 201);
});

export const managerPaymentsHandler: RequestHandler = asyncHandler(async (req, res) => {
  if (!req.user) throw AppError.unauthorized();
  const query = managerPaymentsQuerySchema.parse(req.query);
  const result = await getManagerPayments(req.user.id, query);
  sendSuccess(res, result, "OK");
});

export const stripeWebhookHandler: RequestHandler = asyncHandler(async (req, res) => {
  const signature = req.headers["stripe-signature"];
  const sigHeader = typeof signature === "string" ? signature : undefined;
  const rawBody = Buffer.isBuffer(req.body)
    ? req.body
    : JSON.stringify(req.body ?? {});

  const result = await handleStripeWebhook(rawBody, sigHeader);
  sendSuccess(res, result, "Webhook processed.");
});
