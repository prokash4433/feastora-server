import { z } from "zod";

 
export const roleSchema = z.object({
  role: z.enum(["customer", "manager", "admin"], {
    errorMap: () => ({ message: 'Role must be "customer", "manager" or "admin".' }),
  }),
});

export type RoleInput = z.infer<typeof roleSchema>;
