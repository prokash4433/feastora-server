import type { RequestHandler } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { AppError } from "../../utils/app-error.js";
import { changeUserRole } from "./users.service.js";
import { roleSchema } from "./users.validation.js";

/**
 * HTTP translation for the users module — routes stay declarative, services
 * hold the rules, repositories hold the queries (app.ts layering rule).
 * Handlers throw `AppError`s; `middlewares/error-handler.ts` renders them in
 * the uniform JSON envelope.
 */

/**
 * GET /users/me — who the verified JWT belongs to (FR-055 session identity).
 * `requireAuth` has already run, so `req.user` is present; the defensive
 * check keeps the handler total anyway.
 */
export const getMe: RequestHandler = (req, res) => {
  const user = req.user;
  if (!user) throw AppError.unauthorized();
  sendSuccess(res, user, "OK");
};

/**
 * PATCH /admin/users/:id/role — admin authorizes / promotes accounts
 * (FR-014, FR-072). The body is validated with `roleSchema`, the actor and
 * role constraints live in `users.service.ts`.
 */
export const changeUserRoleHandler: RequestHandler = asyncHandler(async (req, res) => {
  const { role } = roleSchema.parse(req.body);
  const actor = req.user;
  if (!actor) throw AppError.unauthorized();

  const targetId = req.params.id;
  if (typeof targetId !== "string" || targetId.length === 0) {
    throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  }

  const user = await changeUserRole(actor.id, targetId, role);
  sendSuccess(res, user, "Role updated.");
});
