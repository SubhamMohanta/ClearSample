import type { Prisma } from "@/generated/prisma/client";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Page, paginationMeta, toSkipTake } from "@/lib/pagination";
import { getPrisma } from "@/lib/prisma";
import { AUDIT_ACTIONS, recordAudit } from "@/modules/audit/audit.repository";
import type { AuthUser } from "@/modules/auth/session";
import { findGenreById } from "@/modules/genres/genres.repository";
import { findRightsHolderProfileByUserId } from "@/modules/profiles/profiles.repository";
import {
  countSamples,
  createSample as insertSample,
  findSamples,
  findSampleWithOwner,
  type OwnerSample,
  type PublicSample,
  softDeleteSample,
  updateSample as saveSample,
} from "./samples.repository";
import type { CreateSampleInput, ListSamplesQuery, UpdateSampleInput } from "./samples.schemas";

const PUBLISH_REQUIRES_VERIFICATION =
  "Only verified rights holders can publish samples. Submit a verification request first.";

const SORT_ORDERS: Record<ListSamplesQuery["sort"], Prisma.SampleOrderByWithRelationInput> = {
  newest: { createdAt: "desc" },
  oldest: { createdAt: "asc" },
  price_asc: { priceMinor: "asc" },
  price_desc: { priceMinor: "desc" },
  bpm_asc: { bpm: "asc" },
  bpm_desc: { bpm: "desc" },
  title: { title: "asc" },
};

async function requireRightsHolderProfile(actor: AuthUser) {
  const profile = await findRightsHolderProfileByUserId(getPrisma(), actor.id);
  if (!profile) throw new ForbiddenError("Only rights holders can manage samples.");
  return profile;
}

async function assertGenreExists(genreId: string): Promise<void> {
  const genre = await findGenreById(getPrisma(), genreId);
  if (!genre) throw new ValidationError("The selected genre does not exist.");
}

/** Removes the internal owner user id before a sample is returned to a client. */
function withoutOwnerUserId<T extends { rightsHolder: { userId: string } }>(sample: T) {
  const { userId: _userId, ...rightsHolder } = sample.rightsHolder;
  return { ...sample, rightsHolder };
}

export async function createSample(
  actor: AuthUser,
  input: CreateSampleInput,
): Promise<OwnerSample> {
  const profile = await requireRightsHolderProfile(actor);

  // Publishing makes an ownership claim visible to producers, so it is only
  // available once an admin has verified the rights holder.
  if (input.status === "PUBLISHED" && profile.verificationStatus !== "VERIFIED") {
    throw new ForbiddenError(PUBLISH_REQUIRES_VERIFICATION);
  }
  await assertGenreExists(input.genreId);

  return getPrisma().$transaction(async (tx) => {
    // The owner comes from the session, never from the request body.
    const sample = await insertSample(tx, { ...input, rightsHolderId: profile.id });
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.SAMPLE_CREATED,
      entityType: "Sample",
      entityId: sample.id,
      metadata: { status: sample.status },
    });
    return sample;
  });
}

/**
 * Lists samples.
 *
 * - Everyone (even logged out) can browse PUBLISHED samples.
 * - A rights holder can pass mine=true to see their own samples in any status.
 * - An admin can filter by any status.
 * Everybody else is restricted to PUBLISHED no matter what they ask for.
 */
export async function listSamples(
  viewer: AuthUser | null,
  query: ListSamplesQuery,
): Promise<Page<PublicSample>> {
  const db = getPrisma();
  const where: Prisma.SampleWhereInput = { deletedAt: null };

  if (query.mine === "true") {
    if (!viewer) throw new ForbiddenError("Log in as a rights holder to list your own samples.");
    const profile = await requireRightsHolderProfile(viewer);
    where.rightsHolderId = profile.id;
    if (query.status) where.status = query.status;
  } else if (viewer?.role === "ADMIN") {
    where.status = query.status ?? "PUBLISHED";
  } else {
    where.status = "PUBLISHED";
  }

  if (query.q) {
    where.OR = [
      { title: { contains: query.q, mode: "insensitive" } },
      { description: { contains: query.q, mode: "insensitive" } },
      { mood: { contains: query.q, mode: "insensitive" } },
    ];
  }
  if (query.genre) where.genre = { slug: query.genre.toLowerCase() };
  if (query.key) where.musicalKey = { equals: query.key, mode: "insensitive" };
  if (query.minBpm !== undefined || query.maxBpm !== undefined) {
    where.bpm = { gte: query.minBpm, lte: query.maxBpm };
  }
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.priceMinor = { gte: query.minPrice, lte: query.maxPrice };
  }

  const [items, total] = await Promise.all([
    findSamples(db, {
      where,
      // The id is a tie-breaker so that paging is stable when values are equal.
      orderBy: [SORT_ORDERS[query.sort], { id: "asc" }],
      ...toSkipTake(query),
    }),
    countSamples(db, where),
  ]);

  return { items, meta: paginationMeta(query, total) };
}

/**
 * Returns one sample.
 * Unpublished samples are visible only to their owner and to admins. Everyone
 * else gets 404 (not 403), so they cannot even learn that the sample exists.
 */
export async function getSample(viewer: AuthUser | null, id: string) {
  const sample = await findSampleWithOwner(getPrisma(), id);
  if (!sample) throw new NotFoundError("Sample not found.");

  const isOwner = viewer?.id === sample.rightsHolder.userId;
  const isAdmin = viewer?.role === "ADMIN";

  if (isOwner || isAdmin) return withoutOwnerUserId(sample);
  if (sample.status !== "PUBLISHED") throw new NotFoundError("Sample not found.");

  // Not the owner: strip the owner-only fields.
  const {
    audioFileReference: _audio,
    fileSizeBytes: _size,
    audioMimeType: _mime,
    ...publicFields
  } = withoutOwnerUserId(sample);
  return publicFields;
}

/** Loads a sample and makes sure the caller owns it. */
async function requireOwnedSample(actor: AuthUser, id: string) {
  const sample = await findSampleWithOwner(getPrisma(), id);
  if (!sample) throw new NotFoundError("Sample not found.");

  if (sample.rightsHolder.userId !== actor.id) {
    // Do not reveal other people's drafts; published samples are public anyway.
    if (sample.status !== "PUBLISHED") throw new NotFoundError("Sample not found.");
    throw new ForbiddenError("You can only modify your own samples.");
  }
  return sample;
}

export async function updateSample(
  actor: AuthUser,
  id: string,
  input: UpdateSampleInput,
): Promise<OwnerSample> {
  const sample = await requireOwnedSample(actor, id);

  if (input.status === "PUBLISHED" && sample.rightsHolder.verificationStatus !== "VERIFIED") {
    throw new ForbiddenError(PUBLISH_REQUIRES_VERIFICATION);
  }
  if (input.genreId) await assertGenreExists(input.genreId);

  return getPrisma().$transaction(async (tx) => {
    const updated = await saveSample(tx, id, input);
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.SAMPLE_UPDATED,
      entityType: "Sample",
      entityId: id,
      metadata: { changedFields: Object.keys(input) },
    });
    return updated;
  });
}

export async function deleteSample(actor: AuthUser, id: string): Promise<void> {
  await requireOwnedSample(actor, id);

  await getPrisma().$transaction(async (tx) => {
    await softDeleteSample(tx, id);
    await recordAudit(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.SAMPLE_DELETED,
      entityType: "Sample",
      entityId: id,
    });
  });
}
