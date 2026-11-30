import { describe, expect, it } from "vitest";
import { z } from "zod";
import { PayloadTooLargeError, RateLimitError, UnsupportedMediaTypeError } from "@/lib/errors";
import { paginationMeta, paginationSchema, toSkipTake } from "@/lib/pagination";
import { createRateLimiter, enforceRateLimit, getClientKey } from "@/lib/rate-limit";
import { MAX_JSON_BODY_BYTES, parseIdParam, parseQuery, readJsonBody } from "@/lib/request";
import { passwordSchema, registerSchema } from "@/modules/auth/auth.schemas";

const schema = z.strictObject({ name: z.string() });

function post(body: string, headers: Record<string, string> = { "content-type": "application/json" }) {
  return new Request("http://localhost/test", { method: "POST", headers, body });
}

describe("readJsonBody", () => {
  it("returns the validated body", async () => {
    expect(await readJsonBody(post('{"name":"Asha"}'), schema)).toEqual({ name: "Asha" });
  });

  it("accepts a content type with a charset", async () => {
    const request = post('{"name":"Asha"}', { "content-type": "application/json; charset=utf-8" });

    expect(await readJsonBody(request, schema)).toEqual({ name: "Asha" });
  });

  it("rejects bodies that are not declared as JSON", async () => {
    const form = post("name=Asha", { "content-type": "application/x-www-form-urlencoded" });
    const noType = new Request("http://localhost/test", { method: "POST" });

    await expect(readJsonBody(form, schema)).rejects.toThrow(UnsupportedMediaTypeError);
    await expect(readJsonBody(noType, schema)).rejects.toThrow(UnsupportedMediaTypeError);
  });

  it("rejects malformed JSON with a validation error", async () => {
    await expect(readJsonBody(post("{not json"), schema)).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });
  });

  it("rejects data that does not match the schema", async () => {
    await expect(readJsonBody(post('{"name":1}'), schema)).rejects.toThrow(z.ZodError);
    await expect(readJsonBody(post('{"name":"a","extra":true}'), schema)).rejects.toThrow(
      z.ZodError,
    );
  });

  it("rejects a body larger than the limit", async () => {
    const huge = JSON.stringify({ name: "x".repeat(MAX_JSON_BODY_BYTES + 1) });

    await expect(readJsonBody(post(huge), schema)).rejects.toThrow(PayloadTooLargeError);
  });

  it("rejects an oversized body even when the content-length header lies", async () => {
    const huge = JSON.stringify({ name: "x".repeat(MAX_JSON_BODY_BYTES + 1) });
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(huge));
        controller.close();
      },
    });
    const request = new Request("http://localhost/test", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "10" },
      body: stream,
      duplex: "half",
    } as RequestInit);

    await expect(readJsonBody(request, schema)).rejects.toThrow(PayloadTooLargeError);
  });
});

describe("parseQuery and parseIdParam", () => {
  it("reads and converts query parameters", () => {
    const request = new Request("http://localhost/test?page=3&pageSize=10");

    expect(parseQuery(request, paginationSchema)).toEqual({ page: 3, pageSize: 10 });
  });

  it("accepts a UUID and treats anything else as not found", () => {
    const id = crypto.randomUUID();

    expect(parseIdParam(id)).toBe(id);
    expect(() => parseIdParam("1 OR 1=1")).toThrow(expect.objectContaining({ statusCode: 404 }));
  });
});

describe("pagination", () => {
  it("applies defaults", () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it.each([{ page: "0" }, { page: "-1" }, { pageSize: "0" }, { pageSize: "51" }, { page: "abc" }])(
    "rejects %o",
    (input) => {
      expect(paginationSchema.safeParse(input).success).toBe(false);
    },
  );

  it("converts a page number to skip/take", () => {
    expect(toSkipTake({ page: 3, pageSize: 20 })).toEqual({ skip: 40, take: 20 });
  });

  it("calculates the number of pages", () => {
    expect(paginationMeta({ page: 1, pageSize: 20 }, 41).totalPages).toBe(3);
    expect(paginationMeta({ page: 1, pageSize: 20 }, 0).totalPages).toBe(0);
  });
});

describe("rate limiter", () => {
  it("allows requests up to the limit and then refuses", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });

    const results = [1, 2, 3, 4].map(() => limiter.check("ip", 1_000).allowed);

    expect(results).toEqual([true, true, true, false]);
  });

  it("counts each key separately", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("b", 0).allowed).toBe(true);
    expect(limiter.check("a", 0).allowed).toBe(false);
  });

  it("allows requests again once the window has passed", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.check("ip", 0);

    expect(limiter.check("ip", 59_999).allowed).toBe(false);
    expect(limiter.check("ip", 60_000).allowed).toBe(true);
  });

  it("reports how long to wait", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.check("ip", 0);

    expect(limiter.check("ip", 15_000).retryAfterSeconds).toBe(45);
  });

  it("throws a 429 error through enforceRateLimit", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    enforceRateLimit(limiter, "ip");

    expect(() => enforceRateLimit(limiter, "ip")).toThrow(RateLimitError);
  });

  it("uses the first forwarded address as the client key", () => {
    const request = new Request("http://localhost/", {
      headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
    });

    expect(getClientKey(request)).toBe("203.0.113.7");
    expect(getClientKey(new Request("http://localhost/"))).toBe("unknown");
  });
});

describe("registration validation", () => {
  const valid = {
    name: "Asha Rao",
    email: "asha@example.test",
    password: "a-long-enough-password",
    role: "PRODUCER",
  };

  it("accepts valid input and normalises the email", () => {
    const parsed = registerSchema.parse({ ...valid, email: " Asha@Example.TEST " });

    expect(parsed.email).toBe("asha@example.test");
  });

  it("only allows the self-service roles", () => {
    expect(registerSchema.safeParse({ ...valid, role: "RIGHTS_HOLDER" }).success).toBe(true);
    expect(registerSchema.safeParse({ ...valid, role: "ADMIN" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, role: undefined }).success).toBe(false);
  });

  it("rejects unknown properties", () => {
    expect(registerSchema.safeParse({ ...valid, emailVerifiedAt: "2020-01-01" }).success).toBe(
      false,
    );
  });

  it("requires at least 10 characters and at most 72 bytes for a password", () => {
    expect(passwordSchema.safeParse("123456789").success).toBe(false);
    expect(passwordSchema.safeParse("1234567890").success).toBe(true);
    expect(passwordSchema.safeParse("a".repeat(72)).success).toBe(true);
    expect(passwordSchema.safeParse("a".repeat(73)).success).toBe(false);
    // 25 three-byte characters are 75 bytes although only 25 characters long.
    expect(passwordSchema.safeParse("€".repeat(25)).success).toBe(false);
  });
});
