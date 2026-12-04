import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/v1/health without a real database: the Prisma client and the
 * environment are replaced by stand-ins, so this runs in `npm test`.
 * tests/integration/health.route*.test.ts cover the same route against a
 * real PostgreSQL + pgvector server.
 */
// vi.mock runs before the rest of the file, so its values are created with vi.hoisted.
const { queryRaw, SECRET_KEY, SECRET_URL } = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  SECRET_KEY: "AIza-not-a-real-key-but-must-never-leak",
  SECRET_URL: "postgresql://owner:neon-secret@ep-example.neon.tech/clearsample",
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ $queryRaw: queryRaw }) }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ AI_PROVIDER: "gemini", GEMINI_API_KEY: SECRET_KEY, DATABASE_URL: SECRET_URL }),
}));

import { GET } from "@/app/api/v1/health/route";

/** SELECT 1, then the pg_extension lookup. */
function databaseAnswers({ pgvector }: { pgvector: boolean }) {
  queryRaw.mockResolvedValueOnce([{ "?column?": 1 }]).mockResolvedValueOnce([{ installed: pgvector }]);
}

async function callHealth() {
  const response = await GET(new Request("http://localhost/api/v1/health"), undefined);
  const text = await response.text();
  return { response, text, body: JSON.parse(text) };
}

beforeEach(() => {
  queryRaw.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/v1/health (unit)", () => {
  it("returns 200 with the readiness fields when the database and pgvector are up", async () => {
    databaseAnswers({ pgvector: true });

    const { response, body } = await callHealth();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      status: "ok",
      database: "up",
      pgvector: true,
      aiProvider: "gemini",
    });
    expect(Number.isNaN(Date.parse(body.data.timestamp))).toBe(false);
  });

  it("returns 503 when the database is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    queryRaw.mockRejectedValueOnce(new Error(`connect ECONNREFUSED ${SECRET_URL}`));

    const { response, body, text } = await callHealth();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.details).toMatchObject({ status: "degraded", database: "down", pgvector: false });
    expect(text).not.toContain("ECONNREFUSED");
    expect(text).not.toContain("neon-secret");
  });

  it("returns 503 when the pgvector extension is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    databaseAnswers({ pgvector: false });

    const { response, body } = await callHealth();

    expect(response.status).toBe(503);
    expect(body.error.details).toMatchObject({ status: "degraded", database: "up", pgvector: false });
  });

  it("never exposes the API key or the connection string", async () => {
    databaseAnswers({ pgvector: true });

    const { text } = await callHealth();

    expect(text).not.toContain(SECRET_KEY);
    expect(text).not.toContain("postgresql://");
  });
});
