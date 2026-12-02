import { ZodError } from "zod";
import { fail } from "./api-response";
import { AppError, ERROR_CODES } from "./errors";
import { logger } from "./logger";

/**
 * The PostgreSQL error code (SQLSTATE) behind a Prisma error, if there is one.
 * Read by shape instead of importing Prisma, so this file stays free of
 * database code.
 */
function getSqlState(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const meta = (error as { meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } } }).meta;
  const code = meta?.driverAdapterError?.cause?.originalCode;
  return typeof code === "string" ? code : undefined;
}

/** Prisma's own error code ("P2025"...), if this is a Prisma request error. */
function getPrismaCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return name === "PrismaClientKnownRequestError" && typeof code === "string" ? code : undefined;
}

/**
 * PostgreSQL refused a piece of text itself:
 *   22P05  a character the database's encoding cannot store (for example an
 *          emoji sent to a database that was not created as UTF-8)
 *   22021  text that is not valid in the database's encoding (for example a
 *          NUL character, which PostgreSQL never stores)
 * Both are problems with what the caller sent, so they are a 400, not a 500.
 */
const UNSTORABLE_TEXT_SQLSTATES = new Set(["22P05", "22021"]);

/**
 * Converts anything that was thrown into an HTTP response.
 *
 * - AppError: an expected failure. Its status, code and message go to the client.
 * - ZodError: input failed validation. Becomes a 400 listing the invalid fields.
 * - Text the database cannot store: a 400 that says so (see above).
 * - A row that vanished between reading and writing it (Prisma P2025): 404.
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

  const sqlState = getSqlState(error);
  if (sqlState && UNSTORABLE_TEXT_SQLSTATES.has(sqlState)) {
    logger.warn("Rejected text the database cannot store", { sqlState });
    return fail(
      400,
      ERROR_CODES.VALIDATION_ERROR,
      "The text contains characters that can't be saved here, such as emoji or symbols. " +
        "Remove them and try again.",
    );
  }

  if (getPrismaCode(error) === "P2025") {
    return fail(404, ERROR_CODES.NOT_FOUND, "The record you tried to change no longer exists.");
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
