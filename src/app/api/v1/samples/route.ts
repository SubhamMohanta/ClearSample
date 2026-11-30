import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { parseQuery, readJsonBody } from "@/lib/request";
import { getCurrentUser, requireRole } from "@/modules/auth/session";
import { createSampleSchema, listSamplesQuerySchema } from "@/modules/samples/samples.schemas";
import { createSample, listSamples } from "@/modules/samples/samples.service";

/**
 * GET /api/v1/samples
 * Public. Lists published samples with search, filters, sorting and paging.
 * Rights holders can add ?mine=true to list their own samples.
 */
export const GET = withErrorHandling(async (request) => {
  const query = parseQuery(request, listSamplesQuerySchema);
  const viewer = await getCurrentUser();
  // A suspended account browses the catalogue like a logged-out visitor.
  const activeViewer = viewer?.accountStatus === "ACTIVE" ? viewer : null;

  const { items, meta } = await listSamples(activeViewer, query);
  return ok(items, { meta });
});

/** POST /api/v1/samples - rights holders only. Creates a sample owned by the caller. */
export const POST = withErrorHandling(async (request) => {
  const user = await requireRole("RIGHTS_HOLDER");
  const input = await readJsonBody(request, createSampleSchema);
  return ok(await createSample(user, input), { status: 201 });
});
