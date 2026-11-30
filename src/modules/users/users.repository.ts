import type { Prisma } from "@/generated/prisma/client";
import type { AccountStatus, Role } from "@/generated/prisma/enums";
import type { DbClient } from "@/lib/prisma";

/**
 * User data access.
 *
 * `publicUserSelect` lists the only user columns that may ever leave the
 * server. The password hash is not in it, and every query that returns a user
 * to a caller uses this select, so the hash cannot leak by accident.
 */
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  accountStatus: true,
  emailVerifiedAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export type PublicUser = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

export function findUserById(db: DbClient, id: string): Promise<PublicUser | null> {
  return db.user.findUnique({ where: { id }, select: publicUserSelect });
}

/** Only for checking a password at login. Never return this object to a client. */
export function findUserForLogin(db: DbClient, email: string) {
  return db.user.findUnique({
    where: { email },
    select: { ...publicUserSelect, passwordHash: true },
  });
}

/**
 * Creates a user together with the profile that matches their role.
 * Prisma runs a nested create as one transaction: if the profile cannot be
 * created, the user is not created either.
 */
export function createUserWithProfile(
  db: DbClient,
  input: { name: string; email: string; passwordHash: string; role: Role },
): Promise<PublicUser> {
  return db.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      role: input.role,
      producerProfile:
        input.role === "PRODUCER" ? { create: { displayName: input.name } } : undefined,
      rightsHolderProfile:
        input.role === "RIGHTS_HOLDER" ? { create: { organizationName: input.name } } : undefined,
    },
    select: publicUserSelect,
  });
}

export function updateUserName(db: DbClient, id: string, name: string): Promise<PublicUser> {
  return db.user.update({ where: { id }, data: { name }, select: publicUserSelect });
}

export function updateUserAccountStatus(
  db: DbClient,
  id: string,
  accountStatus: AccountStatus,
): Promise<PublicUser> {
  return db.user.update({ where: { id }, data: { accountStatus }, select: publicUserSelect });
}

export function findUsers(
  db: DbClient,
  args: { where: Prisma.UserWhereInput; skip: number; take: number },
): Promise<PublicUser[]> {
  return db.user.findMany({
    where: args.where,
    select: publicUserSelect,
    orderBy: { createdAt: "desc" },
    skip: args.skip,
    take: args.take,
  });
}

export function countUsers(db: DbClient, where: Prisma.UserWhereInput): Promise<number> {
  return db.user.count({ where });
}
