import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

interface ErrorPayload {
  success: false;
  message: string;
  error: { code: string; details?: unknown };
}

/**
 * Global error handler. Every error funnels through here so the API always
 * returns the same JSON shape. Unexpected errors are logged in full but only
 * expose a generic message to clients in production.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  let statusCode = 500;
  let message = "Internal server error";
  let code = "INTERNAL_ERROR";
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    code = err.code;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = "Validation failed";
    code = "VALIDATION_ERROR";
    details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = "Validation failed";
    code = "MONGOOSE_VALIDATION_ERROR";
    details = Object.values(err.errors).map((e) => ({
      path: e.path,
      message: e.message,
    }));
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid value for "${err.path}"`;
    code = "CAST_ERROR";
  } else if (
    typeof err === "object" &&
    err !== null &&
    "type" in err &&
    (err as { type?: string }).type === "entity.parse.failed"
  ) {
    statusCode = 400;
    message = "Malformed JSON body";
    code = "BAD_JSON";
  }

  if (statusCode >= 500 && statusCode !== 501) {
    logger.error("Unhandled error", err);
  } else {
    logger.warn(`${statusCode} ${code}: ${message}`);
  }

  const payload: ErrorPayload = {
    success: false,
    // 501 is a deliberate "planned endpoint" response (see
    // utils/not-implemented.ts), so unlike other 5xx it keeps its message
    // even in production — the endpoint inventory is public documentation.
    message:
      statusCode >= 500 && statusCode !== 501 && process.env.NODE_ENV === "production"
        ? "Internal server error"
        : message,
    error: { code },
  };
  if (details !== undefined) {
    payload.error.details = details;
  }

  res.status(statusCode).json(payload);
}
