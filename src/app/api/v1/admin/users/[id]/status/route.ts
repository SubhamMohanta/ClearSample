import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { type IdRouteContext, parseIdParam, readJsonBody } from "@/lib/request";
import { updateUserStatusSchema } from "@/modules/admin/admin.schemas";
import { setUserAccountStatus } from "@/modules/admin/admin.service";
import { requireRole } from "@/modules/auth/session";

/** PATCH /api/v1/admin/users/:id/status - admins only. Suspends or reactivates an account. */
export const PATCH = withErrorHandling<IdRouteContext>(async (request, { params }) => {
  const id = parseIdParam((await params).id);
  const admin = await requireRole("ADMIN");
  const input = await readJsonBody(request, updateUserStatusSchema);

  return ok(await setUserAccountStatus(admin, id, input));
});
