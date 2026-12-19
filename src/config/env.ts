import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/**
 * Environment schema — validated once at startup.
 * Invalid configuration fails fast with a readable report instead of
 * surfacing as a runtime error deep inside the request cycle.
 *
 * Secrets (Stripe, Gemini, Better Auth, ...) are added here as they are
 * introduced in later stages; see `.env.example` for the full inventory.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/feastora"),
  CORS_ORIGINS: z.string().min(1).default("http://localhost:3000"),
});

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
}

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error(`[env] Invalid environment variables:\n${formatIssues(result.error)}`);
  process.exit(1);
}

export const env = Object.freeze({
  ...result.data,
  isProduction: result.data.NODE_ENV === "production",
  corsOrigins: result.data.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
});

export type AppEnv = typeof env;
