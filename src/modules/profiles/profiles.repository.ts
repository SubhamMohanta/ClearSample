import type { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/prisma";

export const producerProfileSelect = {
  id: true,
  displayName: true,
  biography: true,
  preferredGenres: { select: { id: true, name: true, slug: true }, orderBy: { name: "asc" } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProducerProfileSelect;

export const rightsHolderProfileSelect = {
  id: true,
  organizationName: true,
  biography: true,
  verificationStatus: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RightsHolderProfileSelect;

export function findProducerProfileByUserId(db: DbClient, userId: string) {
  return db.producerProfile.findUnique({ where: { userId }, select: producerProfileSelect });
}

export function findRightsHolderProfileByUserId(db: DbClient, userId: string) {
  return db.rightsHolderProfile.findUnique({
    where: { userId },
    select: rightsHolderProfileSelect,
  });
}

/**
 * Returns the producer's profile, creating a minimal one first if the row is
 * missing. Registration always creates the profile together with the user,
 * so this only matters for accounts made some other way (older data, manual
 * database edits). `upsert` with an empty update means "create if absent".
 */
export function ensureProducerProfile(db: DbClient, userId: string, displayName: string) {
  return db.producerProfile.upsert({
    where: { userId },
    update: {},
    create: { userId, displayName },
    select: producerProfileSelect,
  });
}

/** Same as ensureProducerProfile, for rights holders. A new profile starts UNVERIFIED. */
export function ensureRightsHolderProfile(db: DbClient, userId: string, organizationName: string) {
  return db.rightsHolderProfile.upsert({
    where: { userId },
    update: {},
    create: { userId, organizationName },
    select: rightsHolderProfileSelect,
  });
}

/**
 * Saves a producer's profile changes. Uses `upsert` rather than `update`,
 * so a missing profile row is created (named `fallbackDisplayName` unless
 * the request sets a display name) instead of failing with Prisma P2025.
 */
export function saveProducerProfile(
  db: DbClient,
  userId: string,
  fallbackDisplayName: string,
  data: { displayName?: string; biography?: string | null; preferredGenreIds?: string[] },
) {
  const genres = data.preferredGenreIds?.map((id) => ({ id }));
  return db.producerProfile.upsert({
    where: { userId },
    update: {
      displayName: data.displayName,
      biography: data.biography,
      // `set` replaces the whole list of linked genres with the given one.
      preferredGenres: genres ? { set: genres } : undefined,
    },
    create: {
      userId,
      displayName: data.displayName ?? fallbackDisplayName,
      biography: data.biography ?? null,
      preferredGenres: genres ? { connect: genres } : undefined,
    },
    select: producerProfileSelect,
  });
}

/** Saves a rights holder's profile changes, creating the row if it is missing. */
export function saveRightsHolderProfile(
  db: DbClient,
  userId: string,
  fallbackOrganizationName: string,
  data: { organizationName?: string; biography?: string | null },
) {
  return db.rightsHolderProfile.upsert({
    where: { userId },
    update: data,
    create: {
      userId,
      organizationName: data.organizationName ?? fallbackOrganizationName,
      biography: data.biography ?? null,
    },
    select: rightsHolderProfileSelect,
  });
}
