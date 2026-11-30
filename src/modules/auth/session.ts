import type { Role } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import { findUserById, type PublicUser } from "@/modules/users/users.repository";

/**
 * Authentication and authorization helpers ("guards").
 *
 * Every protected route starts by calling one of these. They answer two
 * different questions:
 *   - Authentication: WHO is making this request?   -> requireUser()
 *   - Authorization:  are they ALLOWED to do this?  -> requireRole(), and
 *     ownership checks inside the services.
 *
 * The frontend may hide buttons based on the role, but that is only cosmetic.
 * These server-side checks are what actually protects the data.
 */
export type AuthUser = PublicUser;

/**
 * Returns the logged-in user, or null when nobody is logged in.
 *
 * The session cookie only proves the user's id. The user is then loaded from
 * the database so that the role and account status are always current.
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  return findUserById(getPrisma(), userId);
}

/** Requires a logged-in, active user. Throws 401 or 403 otherwise. */
export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  if (user.accountStatus !== "ACTIVE") {
    throw new ForbiddenError("This account has been suspended.");
  }
  return user;
}

/** Throws 403 unless the user has one of the allowed roles. */
export function assertRole(user: AuthUser, ...allowedRoles: Role[]): void {
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError();
  }
}

/** Requires a logged-in, active user with one of the allowed roles. */
export async function requireRole(...allowedRoles: Role[]): Promise<AuthUser> {
  const user = await requireUser();
  assertRole(user, ...allowedRoles);
  return user;
}
