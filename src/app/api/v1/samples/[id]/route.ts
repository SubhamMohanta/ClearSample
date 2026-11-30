import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam, readJsonBody } from "@/lib/request";
import { getCurrentUser, requireRole } from "@/modules/auth/session";
import { updateSampleSchema } from "@/modules/samples/samples.schemas";
import { deleteSample, getSample, updateSample } from "@/modules/samples/samples.service";

/** GET /api/v1/samples/:id - public for published samples; drafts only for their owner. */
export const GET = withErrorHandling<IdRouteContext>(async (_request, { params }) => {
  const id = parseIdParam((await params).id);
  const viewer = await getCurrentUser();
  const activeViewer = viewer?.accountStatus === "ACTIVE" ? viewer : null;

  return ok(await getSample(activeViewer, id));
});

/** PATCH /api/v1/samples/:id - the rights holder who owns the sample. */
export const PATCH = withErrorHandling<IdRouteContext>(async (request, { params }) => {
  const id = parseIdParam((await params).id);
  const user = await requireRole("RIGHTS_HOLDER");
  const input = await readJsonBody(request, updateSampleSchema);

  return ok(await updateSample(user, id, input));
});

/** DELETE /api/v1/samples/:id - the rights holder who owns the sample. */
export const DELETE = withErrorHandling<IdRouteContext>(async (_request, { params }) => {
  const id = parseIdParam((await params).id);
  const user = await requireRole("RIGHTS_HOLDER");

  await deleteSample(user, id);
  return ok({ deleted: true });
});
