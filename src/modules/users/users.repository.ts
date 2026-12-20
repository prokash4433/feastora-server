import { ObjectId } from "mongodb";
import { db } from "../../config/database.js";
import type { Role } from "../../types/index.js";

/**
 * Data access for the `user` collection — the same collection Better Auth's
 * MongoDB adapter writes on the client side (database-design.md §2.1).
 *
 * Requirements: FR-014, FR-055, FR-069, FR-071, FR-072
 * Planned in: Stage 2 (see feastora-docs/development-roadmap.md).
 *
 * Implemented (Stage 2 — auth):
 *   findById()   lookup used by the role-change flow
 *   setRole()    role writes happen ONLY here, behind requireRole("admin")
 *
 * Planned:
 *   updateProfile() / updateBusiness()
 *   listUsers() / listManagers()   with package/booking counts (FR-071)
 *
 * The repository is the only layer that touches the database, and every
 * query is filtered by the caller's identity before execution (CH-2).
 */

/** Shape handed to services/controllers — `_id` stringified, role normalised. */
export interface UserRecord {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  status: string;
}

/** Raw Better Auth user document (extra fields are ignored on purpose). */
interface UserDoc {
  _id: ObjectId;
  name?: unknown;
  email?: unknown;
  image?: unknown;
  role?: unknown;
  status?: unknown;
}

/** Better Auth's default collection name for users. */
const USERS_COLLECTION = "user";

function toRecord(doc: UserDoc): UserRecord {
  return {
    id: doc._id.toString(),
    name: typeof doc.name === "string" ? doc.name : "",
    email: typeof doc.email === "string" ? doc.email : "",
    image: typeof doc.image === "string" ? doc.image : null,
    // Fail closed (FR-013): anything unexpected reads as customer/active.
    role: doc.role === "manager" || doc.role === "admin" ? doc.role : "customer",
    status: doc.status === "suspended" ? "suspended" : "active",
  };
}

/** Find one user by id — invalid ids simply do not match (→ `null`). */
export async function findById(id: string): Promise<UserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const doc = await db
    .collection<UserDoc>(USERS_COLLECTION)
    .findOne({ _id: new ObjectId(id) });
  return doc ? toRecord(doc) : null;
}

/**
 * Persist a role change (FR-014/FR-072). Direct collection write on purpose:
 * this is the sanctioned admin path that bypasses Better Auth's client-side
 * hooks, which strip `role` from every request payload. Returns the updated
 * record, or `null` when the user does not exist.
 */
export async function setRole(id: string, role: Role): Promise<UserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const updated = await db
    .collection<UserDoc>(USERS_COLLECTION)
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: { role, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  return updated ? toRecord(updated) : null;
}
