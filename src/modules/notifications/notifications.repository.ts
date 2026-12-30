import { ObjectId } from "mongodb";
import { db } from "../../config/database.js";

const NOTIFICATIONS = "notifications";

export interface CreateNotificationInput {
  userId: string;
  role?: "customer" | "manager" | "admin";
  title: string;
  message: string;
  type?: "booking" | "quotation" | "payment" | "system";
  href?: string;
}

export async function createNotification(input: CreateNotificationInput) {
  const doc = {
    userId: input.userId,
    role: input.role ?? "customer",
    title: input.title,
    message: input.message,
    type: input.type ?? "system",
    href: input.href ?? "/dashboard",
    isRead: false,
    createdAt: new Date(),
  };
  const res = await db.collection(NOTIFICATIONS).insertOne(doc);
  return { id: res.insertedId.toString(), ...doc, createdAt: doc.createdAt.toISOString() };
}

export async function listNotificationsForUser(userId: string, limit = 20) {
  const docs = await db
    .collection(NOTIFICATIONS)
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  const unreadCount = await db
    .collection(NOTIFICATIONS)
    .countDocuments({ userId, isRead: false });

  return {
    items: docs.map((n) => ({
      id: n._id.toString(),
      userId: String(n.userId ?? ""),
      role: String(n.role ?? "customer"),
      title: String(n.title ?? ""),
      message: String(n.message ?? ""),
      type: String(n.type ?? "system"),
      href: String(n.href ?? "/dashboard"),
      isRead: Boolean(n.isRead),
      createdAt: n.createdAt instanceof Date ? n.createdAt.toISOString() : String(n.createdAt ?? ""),
    })),
    unreadCount,
  };
}

export async function markNotificationAsRead(userId: string, id: string) {
  if (!ObjectId.isValid(id)) return false;
  const res = await db
    .collection(NOTIFICATIONS)
    .updateOne({ _id: new ObjectId(id), userId }, { $set: { isRead: true } });
  return res.matchedCount > 0;
}

export async function markAllNotificationsAsRead(userId: string) {
  await db
    .collection(NOTIFICATIONS)
    .updateMany({ userId, isRead: false }, { $set: { isRead: true } });
}
