/**
 * Application errors.
 *
 * Services throw one of these when a request cannot be fulfilled for a reason
 * the client should hear about (bad input, not logged in, not allowed, ...).
 * The API layer (see api-handler.ts) turns them into HTTP responses.
 *
 * Anything that is NOT an AppError is treated as an unexpected bug: it is
 * logged on the server and the client only sees a generic 500 message.
 */
export const ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",
  UNSUPPORTED_MEDIA_TYPE: "UNSUPPORTED_MEDIA_TYPE",
  RATE_LIMITED: "RATE_LIMITED",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  /** Optional extra information that is safe to show to the client. */
  readonly details?: unknown;

  constructor(statusCode: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/** 400: the request data is missing or malformed. */
export class ValidationError extends AppError {
  constructor(message = "The request data is invalid.", details?: unknown) {
    super(400, ERROR_CODES.VALIDATION_ERROR, message, details);
  }
}

/** 401: the caller is not logged in. */
export class UnauthorizedError extends AppError {
  constructor(message = "Authentication is required.") {
    super(401, ERROR_CODES.UNAUTHORIZED, message);
  }
}

/** 403: the caller is logged in but not allowed to do this. */
export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super(403, ERROR_CODES.FORBIDDEN, message);
  }
}

/** 404: the requested resource does not exist (or the caller may not know it exists). */
export class NotFoundError extends AppError {
  constructor(message = "The requested resource was not found.") {
    super(404, ERROR_CODES.NOT_FOUND, message);
  }
}

/** 409: the request conflicts with existing data or with the current state. */
export class ConflictError extends AppError {
  constructor(message = "The request conflicts with the current state of the resource.") {
    super(409, ERROR_CODES.CONFLICT, message);
  }
}

/** 413: the request body is larger than the server accepts. */
export class PayloadTooLargeError extends AppError {
  constructor(message = "The request body is too large.") {
    super(413, ERROR_CODES.PAYLOAD_TOO_LARGE, message);
  }
}

/** 415: the request body is not in a format the server accepts. */
export class UnsupportedMediaTypeError extends AppError {
  constructor(message = "The request body must be sent as application/json.") {
    super(415, ERROR_CODES.UNSUPPORTED_MEDIA_TYPE, message);
  }
}

/** 429: the caller sent too many requests. */
export class RateLimitError extends AppError {
  constructor(retryAfterSeconds?: number) {
    super(
      429,
      ERROR_CODES.RATE_LIMITED,
      "Too many requests. Please try again later.",
      retryAfterSeconds === undefined ? undefined : { retryAfterSeconds },
    );
  }
}
