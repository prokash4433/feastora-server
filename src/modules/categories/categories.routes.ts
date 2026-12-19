import { Router } from "express";
import { notImplemented } from "../../utils/not-implemented.js";

/**
 * Category endpoints — feastora-docs/api-documentation.md §3.1.
 * Mounted at `/api/v1` (see app.ts); paths below are relative to it.
 *
 * Anatomy: routes → controller → service → repository, with zod schemas in
 * `categories.validation.ts`. Replace each 501 stub with that wiring when
 * Stage 2 lands (FR-023 public list, FR-074 admin CRUD).
 */
export const categoriesRouter: Router = Router();

// Public — home page + package filters (FR-023)
categoriesRouter.get(
  "/categories",
  notImplemented("GET", "/categories", "planned in Stage 2"),
);

// Admin CRUD (FR-074)
categoriesRouter.post(
  "/admin/categories",
  notImplemented("POST", "/admin/categories", "planned in Stage 2"),
);
categoriesRouter.patch(
  "/admin/categories/:id",
  notImplemented("PATCH", "/admin/categories/:id", "planned in Stage 2"),
);
categoriesRouter.delete(
  "/admin/categories/:id",
  notImplemented("DELETE", "/admin/categories/:id", "planned in Stage 2"),
);
