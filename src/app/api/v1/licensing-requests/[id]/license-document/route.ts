import { withErrorHandling } from "@/lib/api-handler";
import { type IdRouteContext, parseIdParam } from "@/lib/request";
import { requireUser } from "@/modules/auth/session";
import { getLicenseDocument } from "@/modules/licensing/licensing.service";

/**
 * GET /api/v1/licensing-requests/:id/license-document
 * The participants of the request, or an admin. Downloads the license record
 * as a plain-text file. Answers 404 until the request has been approved.
 *
 * This is the one endpoint that does not use the JSON envelope on success,
 * because it returns a file. Errors still use the standard JSON format.
 */
export const GET = withErrorHandling<IdRouteContext>(async (_request, { params }) => {
  const id = parseIdParam((await params).id);
  const user = await requireUser();

  const document = await getLicenseDocument(user, id);

  return new Response(document.content, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${document.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
});
