import { z } from "zod";

 
export const roleSchema = z.object({
  role: z.enum(["customer", "manager", "admin"], {
    errorMap: () => ({ message: 'Role must be "customer", "manager" or "admin".' }),
  }),
});

export type RoleInput = z.infer<typeof roleSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Name cannot be empty").max(100).optional(),
  image: z.string().trim().nullable().optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(250).optional(),
});

export const updateBusinessProfileSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required").max(150).optional(),
  businessDescription: z.string().trim().max(2000).optional(),
  businessAddress: z.string().trim().max(250).optional(),
  businessPhone: z.string().trim().max(30).optional(),
  businessEmail: z.string().trim().email("Invalid business email").optional().or(z.literal("")),
  businessLogo: z.string().trim().nullable().optional(),
  businessCoverImage: z.string().trim().nullable().optional(),
  cuisineSpecialties: z.array(z.string().trim().max(60)).max(20).optional(),
  serviceAreas: z.array(z.string().trim().max(100)).max(20).optional(),
});

export type UpdateProfileBody = z.infer<typeof updateProfileSchema>;
export type UpdateBusinessProfileBody = z.infer<typeof updateBusinessProfileSchema>;
