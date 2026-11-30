import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { readJsonBody } from "@/lib/request";
import { requireUser } from "@/modules/auth/session";
import { updateMeSchema } from "@/modules/users/users.schemas";
import { updateMe } from "@/modules/users/users.service";

/** GET /api/v1/users/me - any logged-in user. Returns the caller's account. */
export const GET = withErrorHandling(async () => {
  const user = await requireUser();
  return ok(user);
});

/** PATCH /api/v1/users/me - any logged-in user. Only `name` can be changed. */
export const PATCH = withErrorHandling(async (request) => {
  const user = await requireUser();
  const input = await readJsonBody(request, updateMeSchema);
  return ok(await updateMe(user, input));
});
