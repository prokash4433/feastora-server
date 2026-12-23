import { ObjectId } from "mongodb";
import { db } from "../../config/database.js";
import type { Role } from "../../types/index.js";


export interface BusinessProfileRecord {
  businessName?: string;
  businessDescription?: string;
  businessAddress?: string;
  businessPhone?: string;
  businessEmail?: string;
  businessLogo?: string | null;
  businessCoverImage?: string | null;
  cuisineSpecialties?: string[];
  serviceAreas?: string[];
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone?: string;
  address?: string;
  businessProfile?: BusinessProfileRecord;
  role: Role;
  status: string;
}

/** Raw Better Auth user document (extra fields are ignored on purpose). */
interface UserDoc {
  _id: ObjectId;
  name?: unknown;
  email?: unknown;
  image?: unknown;
  phone?: unknown;
  address?: unknown;
  businessProfile?: Record<string, unknown>;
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
    ...(typeof doc.phone === "string" ? { phone: doc.phone } : {}),
    ...(typeof doc.address === "string" ? { address: doc.address } : {}),
    ...(doc.businessProfile && typeof doc.businessProfile === "object"
      ? { businessProfile: doc.businessProfile as BusinessProfileRecord }
      : {}),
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

export interface UpdateProfileInput {
  name?: string;
  image?: string | null;
  phone?: string;
  address?: string;
}

/** Update the authenticated user's profile fields in MongoDB. */
export async function updateProfile(
  id: string,
  input: UpdateProfileInput,
): Promise<UserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof input.name === "string" && input.name.trim()) $set.name = input.name.trim();
  if (input.image !== undefined) $set.image = input.image;
  if (typeof input.phone === "string") $set.phone = input.phone.trim();
  if (typeof input.address === "string") $set.address = input.address.trim();

  const updated = await db
    .collection<UserDoc>(USERS_COLLECTION)
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set },
      { returnDocument: "after" },
    );
  return updated ? toRecord(updated) : null;
}


export async function updateBusinessProfile(
  id: string,
  input: BusinessProfileRecord,
): Promise<UserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  const $set: Record<string, unknown> = { updatedAt: new Date() };

  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      $set[`businessProfile.${key}`] = value;
    }
  }

  const updated = await db
    .collection<UserDoc>(USERS_COLLECTION)
    .findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set },
      { returnDocument: "after" },
    );
  return updated ? toRecord(updated) : null;
}
