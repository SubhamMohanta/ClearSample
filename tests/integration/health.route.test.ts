import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

// Uses the temporary PostgreSQL server started by the global setup.
describe("GET /api/v1/health with a working database", () => {
  let GET: (request: Request, context: unknown) => Promise<Response>;

  beforeAll(async () => {
    // The route reads DATABASE_URL on first use, so set it before importing.
    process.env.DATABASE_URL = inject("databaseUrl");
    ({ GET } = await import("@/app/api/v1/health/route"));
  });

  afterAll(async () => {
    // Close the connection pool so the test process and the server can exit.
    const { getPrisma } = await import("@/lib/prisma");
    await getPrisma().$disconnect();
  });

  it("returns 200 and reports the database as up", async () => {
    const response = await GET(new Request("http://localhost/api/v1/health"), undefined);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(body.data.checks.database.status).toBe("up");
    expect(body.data.database).toBe("up");
  });

  it("confirms the pgvector extension on the migrated database", async () => {
    const response = await GET(new Request("http://localhost/api/v1/health"), undefined);
    const body = await response.json();

    expect(body.data.pgvector).toBe(true);
    // tests/setup/integration-env.ts forces the offline mock provider.
    expect(body.data.aiProvider).toBe("mock");
  });

  it("does not expose the connection string", async () => {
    const response = await GET(new Request("http://localhost/api/v1/health"), undefined);
    const text = await response.text();

    expect(text).not.toContain("postgresql://");
    expect(text).not.toContain("clearsample_test");
  });
});
