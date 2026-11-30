import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";

export type HealthStatus = {
  status: "ok" | "degraded";
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    database: { status: "up" | "down"; latencyMs: number };
  };
};

/** Runs the cheapest possible query to prove the database answers. */
async function pingDatabase(): Promise<void> {
  await getPrisma().$queryRaw`SELECT 1`;
}

/**
 * Reports whether the application and its database are working.
 *
 * The database check is passed in as a parameter (with the real one as the
 * default) so that unit tests can simulate a healthy or a broken database
 * without needing a real one. This technique is called dependency injection.
 *
 * The reason for a failure is logged on the server but never returned,
 * because database error messages can contain hostnames and credentials.
 */
export async function getHealthStatus(
  checkDatabase: () => Promise<void> = pingDatabase,
): Promise<HealthStatus> {
  const startedAt = performance.now();
  let databaseUp = true;

  try {
    await checkDatabase();
  } catch (error) {
    databaseUp = false;
    logger.error("Health check: database is unreachable", error);
  }

  return {
    status: databaseUp ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    checks: {
      database: {
        status: databaseUp ? "up" : "down",
        latencyMs: Math.round(performance.now() - startedAt),
      },
    },
  };
}
