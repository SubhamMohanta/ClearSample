import type { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/prisma";

/**
 * What anyone browsing the catalogue may see.
 * The full-quality file reference is excluded: only the preview is public.
 * The rights holder's verification status is always included, so an
 * unverified ownership claim is never presented as verified.
 */
export const publicSampleSelect = {
  id: true,
  title: true,
  description: true,
  bpm: true,
  musicalKey: true,
  mood: true,
  rightsType: true,
  previewFileReference: true,
  durationSeconds: true,
  priceMinor: true,
  currency: true,
  licensingConditions: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  genre: { select: { id: true, name: true, slug: true } },
  rightsHolder: { select: { id: true, organizationName: true, verificationStatus: true } },
} satisfies Prisma.SampleSelect;

/** What the owner of a sample sees in addition. */
export const ownerSampleSelect = {
  ...publicSampleSelect,
  audioFileReference: true,
  fileSizeBytes: true,
  audioMimeType: true,
} satisfies Prisma.SampleSelect;

export type PublicSample = Prisma.SampleGetPayload<{ select: typeof publicSampleSelect }>;
export type OwnerSample = Prisma.SampleGetPayload<{ select: typeof ownerSampleSelect }>;

export function findSamples(
  db: DbClient,
  args: {
    where: Prisma.SampleWhereInput;
    orderBy: Prisma.SampleOrderByWithRelationInput[];
    skip: number;
    take: number;
  },
): Promise<PublicSample[]> {
  return db.sample.findMany({ ...args, select: publicSampleSelect });
}

export function countSamples(db: DbClient, where: Prisma.SampleWhereInput): Promise<number> {
  return db.sample.count({ where });
}

/** Loads a sample with the owner's user id, which services need for permission checks. */
export function findSampleWithOwner(db: DbClient, id: string) {
  return db.sample.findFirst({
    where: { id, deletedAt: null },
    select: {
      ...ownerSampleSelect,
      rightsHolder: {
        select: { id: true, organizationName: true, verificationStatus: true, userId: true },
      },
    },
  });
}

export function createSample(
  db: DbClient,
  data: Prisma.SampleUncheckedCreateInput,
): Promise<OwnerSample> {
  return db.sample.create({ data, select: ownerSampleSelect });
}

export function updateSample(
  db: DbClient,
  id: string,
  data: Prisma.SampleUncheckedUpdateInput,
): Promise<OwnerSample> {
  return db.sample.update({ where: { id }, data, select: ownerSampleSelect });
}

/** Soft delete: hide the sample but keep the row for existing requests and licenses. */
export async function softDeleteSample(db: DbClient, id: string): Promise<void> {
  await db.sample.update({
    where: { id },
    data: { deletedAt: new Date(), status: "ARCHIVED" },
  });
}
