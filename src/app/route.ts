import { ok } from "@/lib/api-response";

/**
 * GET /
 * Public. This project is an API with no web pages yet, so the root URL
 * answers with a short signpost instead of a 404.
 */
export function GET(): Response {
  return ok({
    name: "ClearSample API",
    description: "Sample clearance marketplace backend. There is no web interface yet.",
    endpoints: {
      health: "/api/v1/health",
      samples: "/api/v1/samples",
      genres: "/api/v1/genres",
      session: "/api/v1/auth/session",
    },
    documentation: "See docs/api.md and docs/openapi.yaml in the repository.",
  });
}
