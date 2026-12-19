import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * Review endpoints — feastora-docs/api-documentation.md §3.10.
 * Mounted at `/api/v1` (see app.ts).
 *
 * Scope is pending confirmation (`OPEN-06`): the assignment requires
 * post-event reviews and dynamic testimonials but specifies no schema.
 * One review per completed booking is the planned rule (FR-025, workflow
 * step 11). Replace the 501 stubs once the scope is confirmed.
 */
export const reviewsRouter: Router = Router();

reviewsRouter.post(
  "/reviews",
  notImplemented("POST", "/reviews", "scope pending OPEN-06"),
);
reviewsRouter.get(
  "/packages/:id/reviews",
  notImplemented("GET", "/packages/:id/reviews", "scope pending OPEN-06"),
);
