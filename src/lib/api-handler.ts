import { ZodError } from "zod";
import { fail } from "./api-response";
import { AppError, ERROR_CODES } from "./errors";
import { logger } from "./logger";

/**
 * Converts anything that was thrown into an HTTP response.
 *
 * - AppError: an expected failure. Its status, code and message go to the client.
 * - ZodError: input failed validation. Becomes a 400 listing the invalid fields.
 * - Anything else: a bug or an infrastructure failure. The details are logged
 *   on the server only; the client gets a generic 500 so that we never leak
 *   stack traces, SQL or other internals.
 */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return fail(error.statusCode, error.code, error.message, error.details);
  }

  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
    return fail(400, ERROR_CODES.VALIDATION_ERROR, "The request data is invalid.", details);
  }

  logger.error("Unhandled error in API route", error);
  return fail(500, ERROR_CODES.INTERNAL_ERROR, "An unexpected error occurred.");
}

type RouteHandler<Context> = (request: Request, context: Context) => Promise<Response> | Response;

/**
 * Wraps a route handler so that every error it throws is turned into a
 * consistent JSON response. Use it for every route:
 *
 *   export const GET = withErrorHandling(async (request) => { ... });
 */
export function withErrorHandling<Context = unknown>(
  handler: RouteHandler<Context>,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}
