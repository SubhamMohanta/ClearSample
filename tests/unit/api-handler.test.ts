import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { toErrorResponse, withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors";

const request = new Request("http://localhost/api/v1/test");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ok", () => {
  it("wraps data in the success envelope", async () => {
    const response = ok({ id: 1 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { id: 1 } });
  });

  it("supports a custom status and meta information", async () => {
    const response = ok([1, 2], { status: 201, meta: { total: 2 } });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ success: true, data: [1, 2], meta: { total: 2 } });
  });

  it("tells caches not to store API responses", () => {
    expect(ok({}).headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("toErrorResponse", () => {
  it.each([
    [new ValidationError(), 400, "VALIDATION_ERROR"],
    [new UnauthorizedError(), 401, "UNAUTHORIZED"],
    [new ForbiddenError(), 403, "FORBIDDEN"],
    [new NotFoundError(), 404, "NOT_FOUND"],
    [new ConflictError(), 409, "CONFLICT"],
    [new RateLimitError(), 429, "RATE_LIMITED"],
  ])("maps %o to its status and code", async (error, status, code) => {
    const response = toErrorResponse(error);
    const body = await response.json();

    expect(response.status).toBe(status);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe(code);
    expect(body.error.message).toBe(error.message);
  });

  it("includes details supplied with an application error", async () => {
    const response = toErrorResponse(new ValidationError("Bad input.", { field: "email" }));

    expect((await response.json()).error.details).toEqual({ field: "email" });
  });

  it("turns a Zod validation failure into a 400 that lists the fields", async () => {
    const schema = z.object({ email: z.email(), age: z.number() });
    const result = schema.safeParse({ email: "not-an-email", age: "ten" });
    if (result.success) throw new Error("expected validation to fail");

    const response = toErrorResponse(result.error);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.map((d: { field: string }) => d.field)).toEqual(["email", "age"]);
  });

  it("hides the details of unexpected errors and logs them instead", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = toErrorResponse(new Error("connection to db at 10.0.0.5 failed"));
    const text = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(text)).toEqual({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
    });
    expect(text).not.toContain("10.0.0.5");
    expect(consoleError).toHaveBeenCalledOnce();
  });
});

describe("withErrorHandling", () => {
  it("passes through the response of a handler that succeeds", async () => {
    const handler = withErrorHandling(async () => ok({ hello: "world" }));

    const response = await handler(request, undefined);

    expect(response.status).toBe(200);
  });

  it("converts a thrown application error into a JSON response", async () => {
    const handler = withErrorHandling(async () => {
      throw new NotFoundError("Sample not found.");
    });

    const response = await handler(request, undefined);

    expect(response.status).toBe(404);
    expect((await response.json()).error.message).toBe("Sample not found.");
  });

  it("converts an unexpected error into a generic 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withErrorHandling(() => {
      throw new TypeError("cannot read properties of undefined");
    });

    const response = await handler(request, undefined);

    expect(response.status).toBe(500);
  });
});

describe("database errors that are really bad input", () => {
  /** The shape Prisma gives a PostgreSQL error passed through its pg driver adapter. */
  function prismaDatabaseError(sqlState: string) {
    return Object.assign(new Error("Invalid `db.model.update()` invocation"), {
      name: "PrismaClientKnownRequestError",
      code: "P2039",
      meta: { driverAdapterError: { cause: { originalCode: sqlState, kind: "postgres" } } },
    });
  }

  it("answers 400, not 500, when the database's encoding cannot store a character", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = toErrorResponse(prismaDatabaseError("22P05"));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.message).toMatch(/can't be saved/);
    // No database internals in the response.
    expect(JSON.stringify(body)).not.toMatch(/WIN1252|22P05|invocation/);
  });

  it("answers 400 for text that is invalid in the database's encoding", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(toErrorResponse(prismaDatabaseError("22021")).status).toBe(400);
  });

  it("answers 404 when the row to change no longer exists (Prisma P2025)", async () => {
    const error = Object.assign(new Error("No record was found for an update."), {
      name: "PrismaClientKnownRequestError",
      code: "P2025",
    });
    const response = toErrorResponse(error);

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
  });

  it("still answers 500 for other database errors", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toErrorResponse(prismaDatabaseError("57014")).status).toBe(500);
  });
});
