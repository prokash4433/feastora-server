import { z } from "zod";

/**
 * Zod schemas for the users endpoints — server-side validation is
 * mandatory on every write (FR-102, api-documentation §1.5).
 *
 * Requirements: FR-014, FR-055, FR-069, FR-071, FR-072
 * Planned in: Stage 2 (see feastora-docs/development-roadmap.md).
 *
 * Implemented:
 *   roleSchema             PATCH /admin/users/:id/role (FR-014, FR-072)
 *
 * Planned:
 *   updateProfileSchema    name, phone, address, image
 *   updateBusinessSchema   business { name, description, contactNumber, address, image }
 *   managerStatusSchema    admin-only status writes (FR-071, OPEN-10)
 *   listUsersQuerySchema   q (name or email), role, status
 *
 * Failures surface as 400 VALIDATION_ERROR with field-level details through
 * `middlewares/error-handler.ts` (the `ZodError` branch).
 */

/**
 * The only payload that may change a role — accepted exclusively on the
 * admin-guarded route (FR-014): roles are never input anywhere else
 * (Better Auth strips them from every client payload, see client auth-server).
 */
export const roleSchema = z.object({
  role: z.enum(["customer", "manager", "admin"], {
    errorMap: () => ({ message: 'Role must be "customer", "manager" or "admin".' }),
  }),
});

export type RoleInput = z.infer<typeof roleSchema>;
