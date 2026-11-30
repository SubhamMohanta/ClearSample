import type { Prisma } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/prisma";

/**
 * Audit log data access.
 *
 * `recordAudit` takes the database client as an argument so that it can run
 * inside the same transaction as the action it describes: either both the
 * action and its log entry are saved, or neither is.
 */
export const AUDIT_ACTIONS = {
  USER_REGISTERED: "USER_REGISTERED",
  USER_STATUS_CHANGED: "USER_STATUS_CHANGED",
  SAMPLE_CREATED: "SAMPLE_CREATED",
  SAMPLE_UPDATED: "SAMPLE_UPDATED",
  SAMPLE_DELETED: "SAMPLE_DELETED",
  VERIFICATION_SUBMITTED: "VERIFICATION_SUBMITTED",
  VERIFICATION_REVIEWED: "VERIFICATION_REVIEWED",
  LICENSING_REQUEST_CREATED: "LICENSING_REQUEST_CREATED",
  LICENSING_REQUEST_STATUS_CHANGED: "LICENSING_REQUEST_STATUS_CHANGED",
  OFFER_CREATED: "OFFER_CREATED",
  LICENSE_ISSUED: "LICENSE_ISSUED",
  LICENSE_REVOKED: "LICENSE_REVOKED",
  DISPUTE_RAISED: "DISPUTE_RAISED",
  DISPUTE_UPDATED: "DISPUTE_UPDATED",
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export type AuditEntry = {
  /** The user who performed the action; null for actions taken by the system. */
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  /** Extra facts about the action. Never put passwords or secrets here. */
  metadata?: Prisma.InputJsonObject;
};

export async function recordAudit(db: DbClient, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({ data: entry });
}

export const auditLogSelect = {
  id: true,
  action: true,
  entityType: true,
  entityId: true,
  metadata: true,
  createdAt: true,
  actor: { select: { id: true, name: true, role: true } },
} satisfies Prisma.AuditLogSelect;

export function findAuditLogs(
  db: DbClient,
  args: { where: Prisma.AuditLogWhereInput; skip: number; take: number },
) {
  return db.auditLog.findMany({
    where: args.where,
    select: auditLogSelect,
    orderBy: { createdAt: "desc" },
    skip: args.skip,
    take: args.take,
  });
}

export function countAuditLogs(db: DbClient, where: Prisma.AuditLogWhereInput) {
  return db.auditLog.count({ where });
}
