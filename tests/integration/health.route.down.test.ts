import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Points the app at a port where nothing is listening, to prove that a
// database outage produces a clean 503 instead of a crash or a leaked error.
describe("GET /api/v1/health with an unreachable database", () => {
  let GET: (request: Request, context: unknown) => Promise<Response>;

  beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.DATABASE_URL = "postgresql://nobody:hidden-password@127.0.0.1:1/missing";
    ({ GET } = await import("@/app/api/v1/health/route"));
  });

  afterAll(async () => {
    const { getPrisma } = await import("@/lib/prisma");
    await getPrisma().$disconnect();
    vi.restoreAllMocks();
  });

  it("returns 503 with the standard error envelope", async () => {
    const response = await GET(new Request("http://localhost/api/v1/health"), undefined);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.details.checks.database.status).toBe("down");
    expect(body.error.details.database).toBe("down");
    expect(body.error.details.pgvector).toBe(false);
  });

  it("does not leak the connection details or the underlying error", async () => {
    const response = await GET(new Request("http://localhost/api/v1/health"), undefined);
    const text = await response.text();

    expect(text).not.toContain("hidden-password");
    expect(text).not.toContain("127.0.0.1");
    expect(text).not.toContain("ECONNREFUSED");
  });
});
