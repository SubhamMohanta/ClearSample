import type { Prisma } from "@/generated/prisma/client";
import type { DisputeStatus } from "@/generated/prisma/enums";
import type { DbClient } from "@/lib/prisma";

export const OPEN_DISPUTE_STATUSES: DisputeStatus[] = ["OPEN", "UNDER_REVIEW"];

export const disputeSelect = {
  id: true,
  reason: true,
  status: true,
  resolutionNotes: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  raisedBy: { select: { id: true, name: true, role: true } },
  resolvedBy: { select: { id: true, name: true } },
  licensingRequest: {
    select: {
      id: true,
      status: true,
      sample: { select: { id: true, title: true } },
      license: { select: { id: true, status: true } },
    },
  },
} satisfies Prisma.DisputeSelect;

export type DisputeView = Prisma.DisputeGetPayload<{ select: typeof disputeSelect }>;

export function createDispute(
  db: DbClient,
  data: { licensingRequestId: string; raisedById: string; reason: string },
): Promise<DisputeView> {
  return db.dispute.create({ data, select: disputeSelect });
}

export function countOpenDisputesByUser(
  db: DbClient,
  licensingRequestId: string,
  raisedById: string,
): Promise<number> {
  return db.dispute.count({
    where: { licensingRequestId, raisedById, status: { in: OPEN_DISPUTE_STATUSES } },
  });
}

export function findDisputes(
  db: DbClient,
  args: { where: Prisma.DisputeWhereInput; skip: number; take: number },
): Promise<DisputeView[]> {
  return db.dispute.findMany({
    where: args.where,
    select: disputeSelect,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: args.skip,
    take: args.take,
  });
}

export function countDisputes(db: DbClient, where: Prisma.DisputeWhereInput): Promise<number> {
  return db.dispute.count({ where });
}

export function findDisputeById(db: DbClient, id: string) {
  return db.dispute.findUnique({
    where: { id },
    select: { id: true, status: true, licensingRequestId: true },
  });
}

export function findDisputeView(db: DbClient, id: string): Promise<DisputeView | null> {
  return db.dispute.findUnique({ where: { id }, select: disputeSelect });
}

/** Applies the update only if the dispute is still in the status we read. */
export async function updateDisputeIfUnchanged(
  db: DbClient,
  args: { id: string; from: DisputeStatus; data: Prisma.DisputeUncheckedUpdateManyInput },
): Promise<boolean> {
  const result = await db.dispute.updateMany({
    where: { id: args.id, status: args.from },
    data: args.data,
  });
  return result.count === 1;
}
