import type cors from "cors";
import { env } from "./env.js";

/**
 * CORS policy — allowlist only, never `*` (feastora-docs/security-plan.md §4).
 *
 * Only the Next.js client origins in `CORS_ORIGINS` may call the API with
 * credentials, which is what lets the auth JWT/cookies flow cross-origin in
 * development. Production origins are added to `.env` at deploy time.
 */
export const corsOptions: cors.CorsOptions = {
  origin: env.corsOrigins,
  credentials: true,
};
