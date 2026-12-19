/**
 * Operational error (expected, safe to surface to API clients).
 * Anything that is not an AppError is treated as a bug and hidden behind a
 * generic 500 in the global error handler.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly isOperational: boolean;

  constructor(statusCode: number, message: string, code = "ERROR", isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, AppError.prototype);
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message = "Bad request", code = "BAD_REQUEST"): AppError {
    return new AppError(400, message, code);
  }

  static unauthorized(
    message = "Authentication required",
    code = "UNAUTHORIZED",
  ): AppError {
    return new AppError(401, message, code);
  }

  static forbidden(message = "Forbidden", code = "FORBIDDEN"): AppError {
    return new AppError(403, message, code);
  }

  static notFound(message = "Resource not found", code = "NOT_FOUND"): AppError {
    return new AppError(404, message, code);
  }

  static conflict(message = "Conflict", code = "CONFLICT"): AppError {
    return new AppError(409, message, code);
  }

  static internal(message = "Internal server error"): AppError {
    return new AppError(500, message, "INTERNAL_ERROR", false);
  }
}
