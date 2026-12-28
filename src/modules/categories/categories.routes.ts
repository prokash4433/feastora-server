import { Router, type Request, type Response } from "express";
import { db } from "../../config/database.js";
import { sendSuccess } from "../../utils/api-response.js";

const INITIAL_CATEGORIES = [
  {
    name: "Wedding Catering",
    slug: "wedding-catering",
    description: "Grand receptions, holud ceremonies & royal multi-course banquets.",
    image:
      "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=900&q=80",
    isActive: true,
  },
  {
    name: "Corporate Catering",
    slug: "corporate-catering",
    description: "Executive lunches, summits, product launches & gala dinners.",
    image:
      "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=900&q=80",
    isActive: true,
  },
  {
    name: "Birthday Party Catering",
    slug: "birthday-party-catering",
    description: "Milestone celebrations, themed buffets & custom dessert tables.",
    image:
      "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=900&q=80",
    isActive: true,
  },
  {
    name: "Outdoor Event Catering",
    slug: "outdoor-event-catering",
    description: "Garden soirées, live grill stations & open-air festivities.",
    image:
      "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?auto=format&fit=crop&w=900&q=80",
    isActive: true,
  },
  {
    name: "Family Gathering Catering",
    slug: "family-gathering-catering",
    description: "Intimate dinners, anniversaries, aqiqah & family reunions.",
    image:
      "https://images.unsplash.com/photo-1529543544282-ea669407fca3?auto=format&fit=crop&w=900&q=80",
    isActive: true,
  },
];

export const categoriesRouter: Router = Router();

// Public — home page + package filters (FR-023)
categoriesRouter.get("/categories", async (_req: Request, res: Response) => {
  const col = db.collection("categories");
  const count = await col.countDocuments({});
  if (count === 0) {
    const now = new Date();
    await col.insertMany(
      INITIAL_CATEGORIES.map((c) => ({ ...c, createdAt: now, updatedAt: now })),
    );
  }

  const docs = await col
    .find({ isActive: { $ne: false } })
    .sort({ createdAt: 1 })
    .toArray();

  const items = docs.map((c) => ({
    id: c._id.toString(),
    name: String(c.name ?? ""),
    slug: String(c.slug ?? ""),
    description: String(c.description ?? ""),
    image: String(c.image ?? ""),
    isActive: c.isActive !== false,
  }));

  sendSuccess(res, { message: "Catering categories", data: items });
});
