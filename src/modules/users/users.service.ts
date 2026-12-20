import { AppError } from "../../utils/app-error.js";
import type { Role } from "../../types/index.js";
import { setRole, type UserRecord } from "./users.repository.js";

/**
 * User & role service — business rules for the users endpoints
 * (FR-014, FR-055, FR-069, FR-071, FR-072).
 *
 * The role lifecycle (feastora-docs/user-roles-and-permissions.md §5):
 * customers self-register, but every transition toward Manager/Admin is an
 * admin action — never self-service (CH-2). Route guards already enforce
 * `requireRole("admin")`; this layer adds the invariants that must hold even
 * for an admin.
 */

/**
 * Change another user's role (admin authorization / promotion flow).
 *
 * Guards on top of the route-level `requireRole("admin")`:
 *  - an admin can never change their *own* role (no self-demotion, no
 *    accidental lock-out of the last admin — the lifecycle has no
 *    self-service transitions at all);
 *  - an unknown target id is a 404, not a silent no-op.
 */
export async function changeUserRole(
  actorId: string,
  targetId: string,
  role: Role,
): Promise<UserRecord> {
  if (actorId === targetId) {
    throw AppError.forbidden("You cannot change your own role.");
  }

  const updated = await setRole(targetId, role);
  if (!updated) {
    throw AppError.notFound("User not found.", "USER_NOT_FOUND");
  }
  return updated;
}
