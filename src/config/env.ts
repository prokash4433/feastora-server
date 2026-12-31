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
 * origin is needed here (CH-2, AD-007). Stripe and Gemini credentials are
 * optional here (payments answer 503 until configured; the AI assistant
 * answers 503 until `GEMINI_API_KEY` is set) — see `.env.example`.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/feastora"),
  CORS_ORIGINS: z.string().min(1).default("https://feastora-client.vercel.app"),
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
  MAX_HTTP_HEADER_SIZE: z.coerce
    .number()
    .int()
    .min(16_384)
    .max(1_048_576)
    .default(131_072),
  /**
   * Origin of the Next.js app that runs Better Auth — must equal the
   * client's `NEXT_PUBLIC_APP_URL` exactly. It is the JWT issuer/audience
   * and hosts the JWKS endpoint (`{BETTER_AUTH_URL}/api/auth/jwks`).
   * A trailing slash is stripped so it always matches the signed issuer.
   */
  BETTER_AUTH_URL: z
    .string()
    .url()
    .default("https://feastora-client.vercel.app")
    .transform((value) => value.replace(/\/+$/, "")),
  /**
   * Public origin of the Next.js client, used to build Stripe Checkout
   * success/cancel URLs server-side. Never accepted from a request body —
   * a client-supplied redirect target would let an attacker turn checkout
   * into an open redirect. Falls back to `BETTER_AUTH_URL` when unset.
   */
  CLIENT_URL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .url()
      .optional()
      .transform((value) => value?.replace(/\/+$/, "")),
  ),
  /**
   * Stripe secret key (`sk_test_...` / `sk_live_...`) and webhook signing
   * secret (`whsec_...`). Both are OPTIONAL at boot so the API still runs
   * before payments are configured — an empty value (a blank line in `.env`
   * or an unset host variable) is treated as "not configured" — but every
   * payment endpoint answers 503 `PAYMENTS_NOT_CONFIGURED` while they are
   * missing (see `modules/payments/stripe.service.ts`). Server-side only —
   * never exposed through a `NEXT_PUBLIC_` variable and never echoed in an
   * API response.
   */
  STRIPE_SECRET_KEY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
  STRIPE_WEBHOOK_SECRET: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
  /**
   * Google Gemini API key for the CaterPro Assistant (FR-092). Server-side
   * ONLY — never prefixed with `NEXT_PUBLIC_`, never echoed in a response and
   * never sent to the browser: every Gemini call happens inside `POST
   * /api/v1/ai/chat` (security-plan.md §S5). OPTIONAL at boot so the API
   * still runs before the key arrives — while it is missing (or left as the
   * `GEMINI_API_KEY=` placeholder in `.env.example`) the chat endpoint
   * answers 503 `AI_NOT_CONFIGURED` and the rest of the API is unaffected.
   *
   * Placeholder values (blank line, `...`, a run of dashes) are treated as
   * "not configured" so a template `.env` never disables the assistant with
   * a fake credential.
   */
  GEMINI_API_KEY: z.preprocess(
    (value) => (isPlaceholderSecret(value) ? undefined : value),
    z.string().min(1).optional(),
  ),
  /**
   * Gemini model id (FR-092). Defaults to a currently supported stable model
   * when unset or left as a placeholder — `.env` may override it (e.g.
   * `GEMINI_AI_MODEL=gemini-2.5-flash`).
   */
  GEMINI_AI_MODEL: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() && !isPlaceholderSecret(value)
        ? value.trim()
        : undefined,
    z.string().min(1).optional(),
  ),
});

/** True for blank lines, ellipses and template dashes — never a real secret. */
function isPlaceholderSecret(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "..." || trimmed === "…") return true;
  // `.env.example` style placeholders: `GEMINI_API_KEY=` / a run of dashes.
  return /^[-_.\s]+$/.test(trimmed);
}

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
  /**
   * Client origin for post-checkout redirects (`CLIENT_URL`, falling back to
   * `BETTER_AUTH_URL`). Used only by the payments module to build absolute
   * success/cancel URLs.
   */
  clientUrl: result.data.CLIENT_URL ?? result.data.BETTER_AUTH_URL,
  /** Stripe secret key — server-side only. `undefined` disables payments. */
  stripeSecretKey: result.data.STRIPE_SECRET_KEY,
  /** Stripe webhook signing secret — server-side only. */
  stripeWebhookSecret: result.data.STRIPE_WEBHOOK_SECRET,
  /**
   * Google Gemini API key — server-side only (FR-092). `undefined` disables
   * the CaterPro Assistant endpoint (503 AI_NOT_CONFIGURED), never the API.
   */
  geminiApiKey: result.data.GEMINI_API_KEY,
  /** Gemini model id used by the assistant; `undefined` → built-in default. */
  geminiModel: result.data.GEMINI_AI_MODEL,
});

if (env.isProduction && (!env.stripeSecretKey || !env.stripeWebhookSecret)) {
  console.warn(
    "[env] STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET are not set — " +
      "payment endpoints will answer 503 until they are configured.",
  );
}

export type AppEnv = typeof env;
