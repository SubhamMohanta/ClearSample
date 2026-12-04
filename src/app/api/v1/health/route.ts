import { withErrorHandling } from "@/lib/api-handler";
import { fail, ok } from "@/lib/api-response";
import { ERROR_CODES } from "@/lib/errors";
import { getHealthStatus } from "@/modules/health/health.service";

// Always run this on request; a cached health check would be meaningless.
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/health
 * Public. Liveness and readiness probe for monitoring and deployments.
 *
 * 200 when the database answers and the pgvector extension is installed;
 * 503 when either check fails (the health object is then in error.details).
 *
 * Data: { status: "ok" | "degraded", database: "up" | "down", pgvector,
 *         aiProvider: "gemini" | "mock", timestamp, uptimeSeconds, checks }
 *
 * Only names and booleans are reported: never a connection string, an API
 * key or the text of an underlying error.
 */
export const GET = withErrorHandling(async () => {
  const health = await getHealthStatus();

  if (health.status !== "ok") {
    return fail(
      503,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      "The service is temporarily unavailable.",
      health,
    );
  }

  return ok(health);
});
