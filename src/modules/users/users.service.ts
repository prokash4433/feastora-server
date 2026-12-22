import { AppError } from "../../utils/app-error.js";
import type { Role } from "../../types/index.js";
import { setRole, type UserRecord } from "./users.repository.js";

 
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
