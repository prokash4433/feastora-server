import { z } from "zod";

 

 
const emptyToUndefined = (value: unknown): unknown => (value === "" ? undefined : value);

const optionalAmount = z.preprocess(
  emptyToUndefined,
  z.coerce.number().min(0, "Price must be 0 or greater").optional(),
);

export const SERVING_STYLES = ["Buffet", "Plated", "Live Station", "Box Meal"] as const;

export const MENU_COURSES = [
  "Starters",
  "Main Course",
  "Desserts",
  "Beverages",
] as const;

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
