import { afterEach, describe, expect, it, vi } from "vitest";

// The service imports the database client, which needs a generated Prisma
// client and a database. Unit tests must not depend on either, so the module
// is replaced with an empty stand-in; the tests inject their own checks.
vi.mock("@/lib/prisma", () => ({ getPrisma: vi.fn() }));

import { getHealthStatus } from "@/modules/health/health.service";

const healthyDeps = {
  checkDatabase: async () => {},
  checkPgvector: async () => true,
  resolveAiProvider: () => "mock" as const,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getHealthStatus", () => {
  it("reports ok when the database answers and pgvector is installed", async () => {
    const health = await getHealthStatus(healthyDeps);

    expect(health.status).toBe("ok");
    expect(health.database).toBe("up");
    expect(health.pgvector).toBe(true);
    expect(health.aiProvider).toBe("mock");
    expect(health.checks.database.status).toBe("up");
    expect(health.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(health.checks.pgvector.installed).toBe(true);
    expect(health.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(health.timestamp))).toBe(false);
  });

  it("reports degraded when the database check fails, without checking pgvector", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const checkPgvector = vi.fn(async () => true);

    const health = await getHealthStatus({
      ...healthyDeps,
      checkDatabase: async () => {
        throw new Error("ECONNREFUSED");
      },
      checkPgvector,
    });

    expect(health.status).toBe("degraded");
    expect(health.database).toBe("down");
    expect(health.checks.database.status).toBe("down");
    expect(health.pgvector).toBe(false);
    expect(checkPgvector).not.toHaveBeenCalled();
  });

  it("reports degraded when pgvector is not installed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const health = await getHealthStatus({ ...healthyDeps, checkPgvector: async () => false });

    expect(health.status).toBe("degraded");
    expect(health.database).toBe("up");
    expect(health.pgvector).toBe(false);
  });

  it("reports degraded when the pgvector check itself fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const health = await getHealthStatus({
      ...healthyDeps,
      checkPgvector: async () => {
        throw new Error("permission denied for table pg_extension");
      },
    });

    expect(health.status).toBe("degraded");
    expect(health.pgvector).toBe(false);
  });

  it("reports the AI provider as null when the environment is invalid", async () => {
    const health = await getHealthStatus({
      ...healthyDeps,
      resolveAiProvider: () => {
        throw new Error("Invalid environment configuration");
      },
    });

    expect(health.aiProvider).toBeNull();
  });

  it("logs the failure but does not return its reason", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const health = await getHealthStatus({
      ...healthyDeps,
      checkDatabase: async () => {
        throw new Error("password authentication failed for user admin");
      },
    });

    expect(JSON.stringify(health)).not.toContain("password");
    expect(consoleError).toHaveBeenCalledOnce();
  });
});
