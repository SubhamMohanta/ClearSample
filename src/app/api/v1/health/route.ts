import { withErrorHandling } from "@/lib/api-handler";
import { fail, ok } from "@/lib/api-response";
import { ERROR_CODES } from "@/lib/errors";
import { getHealthStatus } from "@/modules/health/health.service";

// Always run this on request; a cached health check would be meaningless.
export const dynamic = "force-dynamic";

/**
 * GET /api/v1/health
 * Public. Returns 200 when the app and database work, 503 when the database
 * cannot be reached. Monitoring tools rely on the status code.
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
