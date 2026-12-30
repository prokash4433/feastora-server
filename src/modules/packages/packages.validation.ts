import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown => (value === "" ? undefined : value);

const optionalAmount = z.preprocess(
  emptyToUndefined,
  z.coerce.number().min(0, "Price must be 0 or greater").optional(),
);

export const SERVING_STYLES = ["Buffet", "Plated", "Live Station", "Box Meal"] as const;

export const MENU_COURSES = ["Starters", "Main Course", "Desserts", "Beverages"] as const;

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export const packageIdParamSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_REGEX, "Invalid package id"),
});

export const menuItemsQuerySchema = z.object({
  course: z.preprocess(emptyToUndefined, z.enum(MENU_COURSES).optional()),
  q: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(100, "Search must be 100 characters or fewer").optional(),
  ),
});

const optionalBoolean = z.preprocess((value) => {
  if (value === "" || value === undefined || value === null) return undefined;
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return value;
}, z.boolean().optional());

export const listPackagesQuerySchema = z.object({
  q: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(100, "Search must be 100 characters or fewer").optional(),
  ),
  category: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(300)
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((slug) => slug.trim())
          .filter(Boolean),
      ),
  ),
  servingStyle: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((value) =>
        value
          ?.split(",")
          .map((style) => style.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.enum(SERVING_STYLES)).optional()),
  ),
  availableOnly: optionalBoolean,
  minPrice: optionalAmount,
  maxPrice: optionalAmount,
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(["newest", "price_asc", "price_desc"]).optional(),
  ),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).optional()),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).optional(),
  ),
});

export type ListPackagesQuery = z.infer<typeof listPackagesQuerySchema>;

export const menuItemSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(1, "Menu item name is required").max(120),
  course: z.enum(MENU_COURSES),
  description: z.string().trim().max(500).optional(),
  /** Optional item photo — round-tripped on edit so it is never lost. */
  image: z.string().trim().max(500).optional(),
  dietaryTags: z.array(z.string().trim().max(50)).optional(),
  isVegetarian: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
});

export const createPackageSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(150),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(3000),
  /**
   * Free-form manager note shown on the package detail page
   * (`additionalInfo`). Optional because older clients never sent it — but it
   * must be declared, otherwise zod strips it and the field silently never
   * reaches MongoDB.
   */
  additionalInfo: z
    .string()
    .trim()
    .max(1000, "Additional information must be 1000 characters or fewer")
    .optional(),
  category: z.string().trim().min(1, "Category is required").max(100),
  servingStyle: z.enum(SERVING_STYLES).default("Buffet"),
  pricePerGuest: z.coerce.number().min(1, "Price per guest must be at least 1"),
  minGuests: z.coerce
    .number()
    .int()
    .min(1, "Minimum guests must be at least 1")
    .default(10),
  maxGuests: z.coerce
    .number()
    .int()
    .min(1, "Maximum guests must be at least 1")
    .default(500),
  imageUrl: z.string().trim().optional().nullable(),
  images: z.array(z.string().trim()).max(10).optional(),
  menuItems: z.array(menuItemSchema).default([]),
  cuisineTypes: z.array(z.string().trim().max(60)).optional(),
  isAvailable: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

export const updatePackageSchema = createPackageSchema.partial();

export const managerPackagesQuerySchema = z.object({
  q: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  category: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  isActive: optionalBoolean,
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).default(10),
  ),
});

export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;
export type ManagerPackagesQuery = z.infer<typeof managerPackagesQuerySchema>;
