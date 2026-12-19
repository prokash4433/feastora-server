/**
 * Zod schemas for the packages endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-021, FR-030–FR-041, FR-061–FR-063, FR-073, CH-1
 * Planned in: Stage 3 (see feastora-docs/development-roadmap.md).
 *
 * Planned schemas:
   listPackagesQuerySchema  q, category, minPrice, maxPrice, sort, page, limit (CH-1)
   createPackageSchema      name, description, image, pricePerPerson, minGuestCount,
                            categoryId, additionalInfo, menuItems[] (FR-062)
   updatePackageSchema      partial; price/visibility changes are service-controlled
 *
 * Parsed by `middlewares/validate.ts` in the controller; failures surface as
 * 400 VALIDATION_ERROR with field-level details. Skeleton only.
 */
export {};
