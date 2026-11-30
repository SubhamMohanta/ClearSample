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

export function updateProducerProfile(
  db: DbClient,
  userId: string,
  data: { displayName?: string; biography?: string | null; preferredGenreIds?: string[] },
) {
  return db.producerProfile.update({
    where: { userId },
    data: {
      displayName: data.displayName,
      biography: data.biography,
      // `set` replaces the whole list of linked genres with the given one.
      preferredGenres: data.preferredGenreIds
        ? { set: data.preferredGenreIds.map((id) => ({ id })) }
        : undefined,
    },
    select: producerProfileSelect,
  });
}

export function updateRightsHolderProfile(
  db: DbClient,
  userId: string,
  data: { organizationName?: string; biography?: string | null },
) {
  return db.rightsHolderProfile.update({
    where: { userId },
    data,
    select: rightsHolderProfileSelect,
  });
}
