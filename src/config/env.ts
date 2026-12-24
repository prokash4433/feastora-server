import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/**
 * Environment schema — validated once at startup.
 * Invalid configuration fails fast with a readable report instead of
 * surfacing as a runtime error deep inside the request cycle.
 *
 * Note: the Better Auth *secret* is intentionally absent — Express verifies
 * asymmetric JWTs against the client's JWKS endpoint, so only the client
 * origin is needed here (CH-2, AD-007). Other secrets (Stripe, Gemini, ...)
 * are added as they are introduced in later stages; see `.env.example`.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/feastora"),
  CORS_ORIGINS: z.string().min(1).default("http://localhost:3000"),
  /**
   * Ceiling for the whole request header block, in bytes.
   *
   * Node's default (16 KiB) is too small here: browsers keep one cookie jar
   * per host, so `localhost:3000` and `localhost:5000` receive the *same*
   * cookies. Once that jar grows past the cap, Node answers
   * `431 Request Header Fields Too Large` with an empty body, which browsers
   * render as "This page isn't working" — and every API call fails. The
   * Next.js side runs with `--max-http-header-size`; this keeps the API on an
   * equal (larger) footing. Floor is Node's own default.
   */
  MAX_HTTP_HEADER_SIZE: z.coerce.number().int().min(16_384).max(1_048_576).default(131_072),
  /**
   * Origin of the Next.js app that runs Better Auth — must equal the
   * client's `NEXT_PUBLIC_APP_URL` exactly. It is the JWT issuer/audience
   * and hosts the JWKS endpoint (`{BETTER_AUTH_URL}/api/auth/jwks`).
   * A trailing slash is stripped so it always matches the signed issuer.
   */
  BETTER_AUTH_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform((value) => value.replace(/\/+$/, "")),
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
  /** Request header ceiling passed to `http.createServer({ maxHeaderSize })`. */
  maxHttpHeaderSize: result.data.MAX_HTTP_HEADER_SIZE,
  corsOrigins: result.data.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  /** Client origin running Better Auth — JWT issuer/audience + JWKS base. */
  betterAuthUrl: result.data.BETTER_AUTH_URL,
});

export type AppEnv = typeof env;
