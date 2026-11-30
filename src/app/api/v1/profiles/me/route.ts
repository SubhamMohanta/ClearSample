import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { NotFoundError } from "@/lib/errors";
import { readJsonBody } from "@/lib/request";
import { requireUser } from "@/modules/auth/session";
import {
  updateProducerProfileSchema,
  updateRightsHolderProfileSchema,
} from "@/modules/profiles/profiles.schemas";
import {
  getMyProfile,
  updateMyProducerProfile,
  updateMyRightsHolderProfile,
} from "@/modules/profiles/profiles.service";

/** GET /api/v1/profiles/me - producers and rights holders. Returns the caller's profile. */
export const GET = withErrorHandling(async () => {
  const user = await requireUser();
  return ok(await getMyProfile(user));
});

/**
 * PATCH /api/v1/profiles/me - producers and rights holders.
 * The accepted fields depend on the caller's role, which comes from the
 * session, so each role is validated against its own schema.
 */
export const PATCH = withErrorHandling(async (request) => {
  const user = await requireUser();

  if (user.role === "PRODUCER") {
    const input = await readJsonBody(request, updateProducerProfileSchema);
    return ok(await updateMyProducerProfile(user, input));
  }

  if (user.role === "RIGHTS_HOLDER") {
    const input = await readJsonBody(request, updateRightsHolderProfileSchema);
    return ok(await updateMyRightsHolderProfile(user, input));
  }

  throw new NotFoundError("This account does not have a marketplace profile.");
});
