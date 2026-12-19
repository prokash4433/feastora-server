import type { Request, Response } from "express";

/** 404 fallback for unknown routes — returns the standard JSON envelope. */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    error: { code: "NOT_FOUND" },
  });
}
