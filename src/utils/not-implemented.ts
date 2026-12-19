import type { RequestHandler } from "express";
import { AppError } from "./app-error.js";

/**
 * Placeholder handler for endpoints that exist in the API inventory
 * (feastora-docs/api-documentation.md §3) but are not built yet.
 *
 * Returns `501` with the uniform envelope so clients can tell a *planned*
 * endpoint (501) apart from an unknown route (404). The global error handler
 * keeps the message in production for exactly this status.
 *
 * Delete each stub when its feature stage lands — the final submission must
 * contain none.
 */
export function notImplemented(
  method: string,
  path: string,
  stage: string,
): RequestHandler {
  return () => {
    throw new AppError(
      501,
      `${method} ${path} is not implemented yet — ${stage}.`,
      "NOT_IMPLEMENTED",
    );
  };
}
