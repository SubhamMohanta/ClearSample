import type { Prisma } from "@/generated/prisma/client";
import type { VerificationReviewStatus, VerificationStatus } from "@/generated/prisma/enums";
import type { DbClient } from "@/lib/prisma";

/** What a rights holder sees about their own submissions. */
export const verificationSelect = {
  id: true,
  evidenceDescription: true,
  evidenceFileReference: true,
  status: true,
  reviewNotes: true,
  submittedAt: true,
  reviewedAt: true,
} satisfies Prisma.RightsVerificationSelect;

/** What an admin sees: the submission plus who sent it and who reviewed it. */
export const adminVerificationSelect = {
  ...verificationSelect,
  rightsHolder: {
    select: {
      id: true,
      organizationName: true,
      verificationStatus: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  reviewedBy: { select: { id: true, name: true } },
} satisfies Prisma.RightsVerificationSelect;

export function createVerification(
  db: DbClient,
  data: { rightsHolderId: string; evidenceDescription: string },
) {
  return db.rightsVerification.create({ data, select: verificationSelect });
}

export function findVerificationsByRightsHolder(db: DbClient, rightsHolderId: string) {
  return db.rightsVerification.findMany({
    where: { rightsHolderId },
    select: verificationSelect,
    orderBy: { submittedAt: "desc" },
  });
}

export function countPendingVerifications(db: DbClient, rightsHolderId: string): Promise<number> {
  return db.rightsVerification.count({ where: { rightsHolderId, status: "PENDING" } });
}

export function findVerificationById(db: DbClient, id: string) {
  return db.rightsVerification.findUnique({
    where: { id },
    select: { id: true, status: true, rightsHolderId: true },
  });
}

export function findVerificationForAdmin(db: DbClient, id: string) {
  return db.rightsVerification.findUnique({ where: { id }, select: adminVerificationSelect });
}

export function findVerifications(
  db: DbClient,
  args: { where: Prisma.RightsVerificationWhereInput; skip: number; take: number },
) {
  return db.rightsVerification.findMany({
    where: args.where,
    select: adminVerificationSelect,
    // Oldest first: the queue is reviewed in the order it was submitted.
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    skip: args.skip,
    take: args.take,
  });
}

export function countVerifications(
  db: DbClient,
  where: Prisma.RightsVerificationWhereInput,
): Promise<number> {
  return db.rightsVerification.count({ where });
}

/** Records the decision only if the submission is still pending. */
export async function reviewVerificationIfPending(
  db: DbClient,
  args: {
    id: string;
    status: Exclude<VerificationReviewStatus, "PENDING">;
    reviewedById: string;
    reviewNotes: string | null;
  },
): Promise<boolean> {
  const result = await db.rightsVerification.updateMany({
    where: { id: args.id, status: "PENDING" },
    data: {
      status: args.status,
      reviewedById: args.reviewedById,
      reviewNotes: args.reviewNotes,
      reviewedAt: new Date(),
    },
  });
  return result.count === 1;
}

export async function setRightsHolderVerificationStatus(
  db: DbClient,
  rightsHolderId: string,
  verificationStatus: VerificationStatus,
): Promise<void> {
  await db.rightsHolderProfile.update({
    where: { id: rightsHolderId },
    data: { verificationStatus },
  });
}
