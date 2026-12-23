import type { RequestHandler } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { AppError } from "../../utils/app-error.js";
import { changeUserRole } from "./users.service.js";
import { findById, updateBusinessProfile, updateProfile } from "./users.repository.js";
import {
  roleSchema,
  updateBusinessProfileSchema,
  updateProfileSchema,
} from "./users.validation.js";

 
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

  const input = updateProfileSchema.parse(req.body ?? {});
  const updated = await updateProfile(actor.id, input);

  if (!updated) {
    throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  }
  sendSuccess(res, updated, "Profile updated.");
});

export const updateBusinessHandler: RequestHandler = asyncHandler(async (req, res) => {
  const actor = req.user;
  if (!actor) throw AppError.unauthorized();

  const input = updateBusinessProfileSchema.parse(req.body ?? {});
  const updated = await updateBusinessProfile(actor.id, input);

  if (!updated) {
    throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  }
  sendSuccess(res, updated, "Business profile updated.");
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
