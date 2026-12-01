import type { ApiFailure, ApiSuccess } from "@/lib/api-response";
import type { ErrorCode } from "@/lib/errors";
import type { PaginationMeta } from "@/lib/pagination";

/**
 * Typed fetch wrapper for the ClearSample REST API (browser side).
 *
 * Every endpoint under /api/v1 answers with the same envelope
 * (see src/lib/api-response.ts):
 *
 *   success: { success: true,  data, meta? }
 *   failure: { success: false, error: { code, message, details? } }
 *
 * This module unwraps that envelope so callers get `data` directly, and turns
 * every failure (HTTP error, network error, unexpected body) into one
 * `ApiError` class. TanStack Query hooks and forms then only need to handle
 * one error type.
 *
 * Authentication: the Auth.js session lives in an HttpOnly cookie that
 * JavaScript cannot read. Requests go to the same origin, and the browser
 * attaches the cookie by itself (`credentials: "same-origin"`). No token is
 * ever stored in localStorage.
 *
 * Only types are imported from the server modules above, so no server code
 * ends up in the browser bundle.
 */

// ───────────────────────── Types ─────────────────────────

/**
 * Converts a server-side type into what actually arrives over JSON:
 * `Date` fields become ISO strings. Use it on types imported from the
 * backend, for example `Serialized<PublicSample>`.
 */
export type Serialized<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Serialized<U>[]
    : T extends object
      ? { [K in keyof T]: Serialized<T[K]> }
      : T;

/** A page of results from a list endpoint. */
export type Paginated<T> = { items: T[]; meta: PaginationMeta };

/** Errors created on the client, in addition to the server's error codes. */
export type ClientErrorCode = "NETWORK_ERROR" | "INVALID_RESPONSE";

/** One invalid field, as reported by the server for VALIDATION_ERROR. */
export type FieldIssue = { field: string; message: string };

export class ApiError extends Error {
  /** HTTP status, or 0 when the request never reached the server. */
  readonly status: number;
  /** Stable machine-readable code. Switch on this, not on `message`. */
  readonly code: ErrorCode | ClientErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ErrorCode | ClientErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /**
   * The invalid fields of a VALIDATION_ERROR, keyed by field name, ready for
   * react-hook-form's `setError`. Empty for every other kind of error.
   */
  get fieldErrors(): Record<string, string> {
    if (this.code !== "VALIDATION_ERROR" || !Array.isArray(this.details)) return {};

    const result: Record<string, string> = {};
    for (const issue of this.details) {
      if (isFieldIssue(issue) && !(issue.field in result)) {
        result[issue.field] = issue.message;
      }
    }
    return result;
  }

  /** True for 4xx responses: retrying the same request will not help. */
  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

function isFieldIssue(value: unknown): value is FieldIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as FieldIssue).field === "string" &&
    typeof (value as FieldIssue).message === "string"
  );
}

// ───────────────────────── Request building ─────────────────────────

/** Query-string values. `undefined`, `null` and "" are left out of the URL. */
export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export function buildUrl(path: string, query?: QueryParams): string {
  if (!query) return path;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: QueryParams;
  /** Sent as JSON. The API only accepts application/json bodies. */
  body?: unknown;
  /** Lets TanStack Query cancel requests that are no longer needed. */
  signal?: AbortSignal;
};

type Envelope<T> = { data: T; meta?: Record<string, unknown> };

/**
 * Sends one request and returns the unwrapped envelope.
 * Throws `ApiError` for every kind of failure.
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<Envelope<T>> {
  const { method = "GET", query, body, signal } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch (error) {
    // Let cancellations propagate unchanged; TanStack Query expects that.
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Could not reach ClearSample. Check your connection and try again.",
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }

  if (isFailure(payload)) {
    const { code, message, details } = payload.error;
    throw new ApiError(response.status, code, message, details);
  }

  if (!response.ok || !isSuccess<T>(payload)) {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      response.ok
        ? "The server sent a response the app did not understand."
        : `The server responded with an unexpected error (HTTP ${response.status}).`,
    );
  }

  return { data: payload.data, meta: payload.meta };
}

function isFailure(payload: unknown): payload is ApiFailure {
  return (
    typeof payload === "object" &&
    payload !== null &&
    (payload as ApiFailure).success === false &&
    typeof (payload as ApiFailure).error?.code === "string" &&
    typeof (payload as ApiFailure).error?.message === "string"
  );
}

function isSuccess<T>(payload: unknown): payload is ApiSuccess<T> {
  return (
    typeof payload === "object" &&
    payload !== null &&
    (payload as ApiSuccess<T>).success === true &&
    "data" in payload
  );
}

function isPaginationMeta(meta: unknown): meta is PaginationMeta {
  if (typeof meta !== "object" || meta === null) return false;
  const value = meta as Record<string, unknown>;
  return ["page", "pageSize", "total", "totalPages"].every(
    (key) => typeof value[key] === "number",
  );
}

// ───────────────────────── Public API ─────────────────────────

export const apiClient = {
  /** GET a single resource. */
  async get<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T> {
    return (await request<T>(path, { ...options, method: "GET" })).data;
  },

  /** GET a list endpoint, returning its items together with the pagination meta. */
  async getPage<T>(
    path: string,
    options?: Omit<RequestOptions, "method" | "body">,
  ): Promise<Paginated<T>> {
    const { data, meta } = await request<T[]>(path, { ...options, method: "GET" });
    if (!Array.isArray(data) || !isPaginationMeta(meta)) {
      throw new ApiError(200, "INVALID_RESPONSE", "The server sent a list without paging details.");
    }
    return { items: data, meta };
  },

  async post<T>(path: string, body?: unknown, options?: Pick<RequestOptions, "signal">): Promise<T> {
    return (await request<T>(path, { ...options, method: "POST", body })).data;
  },

  async patch<T>(path: string, body: unknown, options?: Pick<RequestOptions, "signal">): Promise<T> {
    return (await request<T>(path, { ...options, method: "PATCH", body })).data;
  },

  async delete<T>(path: string, options?: Pick<RequestOptions, "signal">): Promise<T> {
    return (await request<T>(path, { ...options, method: "DELETE" })).data;
  },
};

/** A message that is safe and useful to show to the user for any thrown value. */
export function getErrorMessage(error: unknown): string {
  if (isApiError(error)) return error.message;
  return "Something went wrong. Please try again.";
}
