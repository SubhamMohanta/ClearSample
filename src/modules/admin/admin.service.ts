import type { Prisma } from "@/generated/prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { type Page, paginationMeta, toSkipTake } from "@/lib/pagination";
import { getPrisma } from "@/lib/prisma";
import {
  AUDIT_ACTIONS,
  countAuditLogs,
  findAuditLogs,
  recordAudit,
} from "@/modules/audit/audit.repository";
import type { AuthUser } from "@/modules/auth/session";
import {
  countUsers,
  findUserById,
  findUsers,
  type PublicUser,
  updateUserAccountStatus,
} from "@/modules/users/users.repository";
import type {
  ListAuditLogsQuery,
  ListUsersQuery,
  UpdateUserStatusInput,
} from "./admin.schemas";

/**
 * Admin operations. Every function here is reached only through routes that
 * call requireRole("ADMIN") first.
 */

export async function listUsers(query: ListUsersQuery): Promise<Page<PublicUser>> {
  const db = getPrisma();
  const where: Prisma.UserWhereInput = {};

  if (query.role) where.role = query.role;
  if (query.status) where.accountStatus = query.status;
  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: "insensitive" } },
      { email: { contains: query.q, mode: "insensitive" } },
    ];
  }

  const [items, total] = await Promise.all([
    findUsers(db, { where, ...toSkipTake(query) }),
    countUsers(db, where),
  ]);
  return { items, meta: paginationMeta(query, total) };
}

/**
 * Suspends or reactivates an account.
 * A suspended user is rejected by requireUser() on their very next request,
 * because the account status is read from the database every time.
 */
export async function setUserAccountStatus(
  admin: AuthUser,
  userId: string,
  input: UpdateUserStatusInput,
): Promise<PublicUser> {
  // An admin locking themselves out could leave the platform with no admin.
  if (userId === admin.id) {
    throw new ConflictError("You cannot change the status of your own account.");
  }

  const db = getPrisma();
  const target = await findUserById(db, userId);
  if (!target) throw new NotFoundError("User not found.");
  if (target.accountStatus === input.accountStatus) return target;

  return db.$transaction(async (tx) => {
    const updated = await updateUserAccountStatus(tx, userId, input.accountStatus);
    await recordAudit(tx, {
      actorId: admin.id,
      action: AUDIT_ACTIONS.USER_STATUS_CHANGED,
      entityType: "User",
      entityId: userId,
      metadata: {
        from: target.accountStatus,
        to: input.accountStatus,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
    return updated;
  });
}

type AuditLogView = Awaited<ReturnType<typeof findAuditLogs>>[number];

export async function listAuditLogs(query: ListAuditLogsQuery): Promise<Page<AuditLogView>> {
  const db = getPrisma();
  const where: Prisma.AuditLogWhereInput = {
    entityType: query.entityType,
    entityId: query.entityId,
    actorId: query.actorId,
    action: query.action,
  };

  const [items, total] = await Promise.all([
    findAuditLogs(db, { where, ...toSkipTake(query) }),
    countAuditLogs(db, where),
  ]);
  return { items, meta: paginationMeta(query, total) };
}
