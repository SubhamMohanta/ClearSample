import { withErrorHandling } from "@/lib/api-handler";
import { ok } from "@/lib/api-response";
import { getPrisma } from "@/lib/prisma";
import { findAllGenres } from "@/modules/genres/genres.repository";

/**
 * GET /api/v1/genres
 * Public. Lists the genres a sample can belong to. Clients use the ids when
 * creating samples and the slugs when filtering the catalogue.
 */
export const GET = withErrorHandling(async () => {
  return ok(await findAllGenres(getPrisma()));
});
