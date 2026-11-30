import { afterEach, describe, expect, it, vi } from "vitest";

// The service imports the database client, which needs a generated Prisma
// client and a database. Unit tests must not depend on either, so the module
// is replaced with an empty stand-in; the tests inject their own check.
vi.mock("@/lib/prisma", () => ({ getPrisma: vi.fn() }));

import { getHealthStatus } from "@/modules/health/health.service";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getHealthStatus", () => {
  it("reports ok when the database check succeeds", async () => {
    const health = await getHealthStatus(async () => {});

    expect(health.status).toBe("ok");
    expect(health.checks.database.status).toBe("up");
    expect(health.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(health.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(health.timestamp))).toBe(false);
  });

  it("reports degraded when the database check fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const health = await getHealthStatus(async () => {
      throw new Error("ECONNREFUSED");
    });

    expect(health.status).toBe("degraded");
    expect(health.checks.database.status).toBe("down");
  });

  it("logs the failure but does not return its reason", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const health = await getHealthStatus(async () => {
      throw new Error("password authentication failed for user admin");
    });

    expect(JSON.stringify(health)).not.toContain("password");
    expect(consoleError).toHaveBeenCalledOnce();
  });
});
