import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";

export type AiProviderName = "gemini" | "mock";

export type HealthStatus = {
  status: "ok" | "degraded";
  /** Shorthand for checks.database.status. */
  database: "up" | "down";
  /** True when the pgvector ("vector") extension is installed in the database. */
  pgvector: boolean;
  /**
   * Which AI provider the assistant uses. Only the name, never a key.
   * null when the environment configuration is invalid.
   */
  aiProvider: AiProviderName | null;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    database: { status: "up" | "down"; latencyMs: number };
    pgvector: { installed: boolean };
  };
};

export type HealthDependencies = {
  /** Throws when the database does not answer. */
  checkDatabase?: () => Promise<void>;
  /** Resolves to true when the pgvector extension is installed. */
  checkPgvector?: () => Promise<boolean>;
  /** The configured AI provider name. */
  resolveAiProvider?: () => AiProviderName;
};

/** Runs the cheapest possible query to prove the database answers. */
async function pingDatabase(): Promise<void> {
  await getPrisma().$queryRaw`SELECT 1`;
}

/**
 * The AI assistant's vector search needs the "vector" extension, which the
 * add_ai_rag_and_usage_logs migration creates. A database without it (for
 * example a fresh Neon branch that was never migrated) cannot serve the
 * assistant, so it counts as unhealthy.
 */
async function isPgvectorInstalled(): Promise<boolean> {
  const rows = await getPrisma().$queryRaw<{ installed: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS installed
  `;
  return rows[0]?.installed === true;
}

function configuredAiProvider(): AiProviderName {
  return getEnv().AI_PROVIDER;
}

/**
 * Reports whether the application, its database and pgvector are working.
 *
 * The checks are passed in as parameters (with the real ones as defaults) so
 * that unit tests can simulate a healthy or a broken database without needing
 * a real one. This technique is called dependency injection.
 *
 * The reason for a failure is logged on the server but never returned,
 * because database error messages can contain hostnames and credentials.
 */
export async function getHealthStatus({
  checkDatabase = pingDatabase,
  checkPgvector = isPgvectorInstalled,
  resolveAiProvider = configuredAiProvider,
}: HealthDependencies = {}): Promise<HealthStatus> {
  const startedAt = performance.now();
  let databaseUp = true;

  try {
    await checkDatabase();
  } catch (error) {
    databaseUp = false;
    logger.error("Health check: database is unreachable", error);
  }
  const latencyMs = Math.round(performance.now() - startedAt);

  let pgvector = false;
  if (databaseUp) {
    try {
      pgvector = await checkPgvector();
      if (!pgvector) logger.error("Health check: the pgvector extension is not installed");
    } catch (error) {
      logger.error("Health check: could not check the pgvector extension", error);
    }
  }

  let aiProvider: AiProviderName | null = null;
  try {
    aiProvider = resolveAiProvider();
  } catch {
    // Invalid environment: the database check has already failed for the same
    // reason and logged it.
  }

  const healthy = databaseUp && pgvector;
  const database = databaseUp ? "up" : "down";

  return {
    status: healthy ? "ok" : "degraded",
    database,
    pgvector,
    aiProvider,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    checks: {
      database: { status: database, latencyMs },
      pgvector: { installed: pgvector },
    },
  };
}
