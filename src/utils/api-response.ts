import type { Response } from "express";

/** Uniform JSON envelope for every API response. */
export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data?: T;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = "OK",
  statusCode = 200,
): Response {
  const body: ApiEnvelope<T> = { success: true, message, data };
  return res.status(statusCode).json(body);
}

export function sendError(
  res: Response,
  statusCode: number,
  message: string,
  code = "ERROR",
): Response {
  return res.status(statusCode).json({
    success: false,
    message,
    error: { code },
  });
}
