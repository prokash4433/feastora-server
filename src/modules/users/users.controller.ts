import type { RequestHandler } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { AppError } from "../../utils/app-error.js";
import { changeUserRole } from "./users.service.js";
import { findById, updateProfile } from "./users.repository.js";
import { roleSchema } from "./users.validation.js";

 
export const getMe: RequestHandler = asyncHandler(async (req, res) => {
  const actor = req.user;
  if (!actor) throw AppError.unauthorized();
  const user = await findById(actor.id);
  if (!user) throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  sendSuccess(res, user, "OK");
});

export const updateMeHandler: RequestHandler = asyncHandler(async (req, res) => {
  const actor = req.user;
  if (!actor) throw AppError.unauthorized();

  const body = (req.body ?? {}) as Record<string, unknown>;
  const updated = await updateProfile(actor.id, {
    ...(typeof body.name === "string" ? { name: body.name } : {}),
    ...(typeof body.image === "string" || body.image === null
      ? { image: body.image }
      : {}),
    ...(typeof body.phone === "string" ? { phone: body.phone } : {}),
    ...(typeof body.address === "string" ? { address: body.address } : {}),
  });

  if (!updated) {
    throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  }
  sendSuccess(res, updated, "Profile updated.");
});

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
