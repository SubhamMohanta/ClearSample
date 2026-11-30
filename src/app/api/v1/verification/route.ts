import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { readJsonBody } from "@/lib/request";
import { requireRole } from "@/modules/auth/session";
import { submitVerificationSchema } from "@/modules/verification/verification.schemas";
import { submitVerification } from "@/modules/verification/verification.service";

/** POST /api/v1/verification - rights holders only. Submits evidence for admin review. */
export const POST = withErrorHandling(async (request) => {
  const user = await requireRole("RIGHTS_HOLDER");
  const input = await readJsonBody(request, submitVerificationSchema);

  return ok(await submitVerification(user, input), { status: 201 });
});
