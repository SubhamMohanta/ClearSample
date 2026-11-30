import { z } from "zod";
import {
  NotFoundError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from "./errors";

/**
 * Helpers for reading untrusted input from a request.
 *
 * Everything a client sends (body, query string, URL parameters) passes
 * through a Zod schema here before any other code sees it. A schema failure
 * throws a ZodError, which the API layer turns into a 400 response.
 */

/** The largest JSON body the API accepts. Our payloads are a few KB at most. */
export const MAX_JSON_BODY_BYTES = 100 * 1024;

/** Reads the body as text, stopping as soon as it exceeds the limit. */
async function readTextWithLimit(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return "";

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    text += decoder.decode(value, { stream: true });
  }

  return text + decoder.decode();
}

/**
 * Reads and validates a JSON request body.
 *
 * Requiring the "application/json" content type also protects against
 * cross-site request forgery: a web page on another site cannot make a
 * browser send JSON with the user's cookies without our permission (CORS).
 */
export async function readJsonBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new UnsupportedMediaTypeError();
  }

  // Reject early when the client announces an oversized body...
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_JSON_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }

  // ...and enforce the limit while reading, because the header can lie.
  const text = await readTextWithLimit(request, MAX_JSON_BODY_BYTES);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ValidationError("The request body must be valid JSON.");
  }

  return schema.parse(json);
}

/** Validates the query string (?page=2&genre=house) against a schema. */
export function parseQuery<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): z.infer<Schema> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return schema.parse(params);
}

const uuidSchema = z.uuid();

/**
 * Validates an id taken from the URL, such as /samples/:id.
 * A malformed id cannot belong to any record, so it is reported as 404.
 */
export function parseIdParam(value: string): string {
  const result = uuidSchema.safeParse(value);
  if (!result.success) throw new NotFoundError();
  return result.data;
}

/** The `context` argument Next.js passes to a route with an [id] segment. */
export type IdRouteContext = { params: Promise<{ id: string }> };
