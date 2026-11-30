import type { ErrorCode } from "./errors";

/**
 * API response conventions.
 *
 * Every endpoint answers with the same JSON "envelope", so a client can handle
 * all responses the same way:
 *
 *   success: { "success": true,  "data": ..., "meta": ... }
 *   failure: { "success": false, "error": { "code", "message", "details" } }
 *
 * `code` is a stable machine-readable string (clients switch on it);
 * `message` is human-readable and may change.
 */
export type ApiSuccess<T> = {
  success: true;
  data: T;
  /** Extra information about the response, such as pagination. */
  meta?: Record<string, unknown>;
};

export type ApiFailure = {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
};

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

// API responses contain per-user data and must not be stored by shared caches.
const BASE_HEADERS = { "Cache-Control": "no-store" };

export function ok<T>(
  data: T,
  options: { status?: number; meta?: Record<string, unknown> } = {},
): Response {
  const body: ApiSuccess<T> = { success: true, data };
  if (options.meta) body.meta = options.meta;
  return Response.json(body, { status: options.status ?? 200, headers: BASE_HEADERS });
}

export function fail(
  status: number,
  code: ErrorCode,
  message: string,
  details?: unknown,
): Response {
  const body: ApiFailure = { success: false, error: { code, message } };
  if (details !== undefined) body.error.details = details;
  return Response.json(body, { status, headers: BASE_HEADERS });
}
