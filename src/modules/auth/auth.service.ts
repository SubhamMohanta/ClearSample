import { ConflictError } from "@/lib/errors";
import { getPrisma, isUniqueConstraintError } from "@/lib/prisma";
import { AUDIT_ACTIONS, recordAudit } from "@/modules/audit/audit.repository";
import {
  createUserWithProfile,
  findUserForLogin,
  type PublicUser,
} from "@/modules/users/users.repository";
import { credentialsSchema, type RegisterInput } from "./auth.schemas";
import { getDummyHash, hashPassword, verifyPassword } from "./password";

/**
 * Creates a new account and its profile.
 *
 * Duplicate emails are detected by the database's unique constraint rather
 * than by "check first, then insert". Two simultaneous registrations could
 * both pass a check, but only one can pass the constraint.
 *
 * Note: answering "this email is already registered" tells the caller that an
 * account exists. Hiding that would require a working email service (the
 * usual approach is to always answer "check your inbox"), which this project
 * does not have yet. The endpoint is rate limited to slow down probing.
 */
export async function registerUser(input: RegisterInput): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);

  try {
    return await getPrisma().$transaction(async (tx) => {
      const user = await createUserWithProfile(tx, {
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
      });
      await recordAudit(tx, {
        actorId: user.id,
        action: AUDIT_ACTIONS.USER_REGISTERED,
        entityType: "User",
        entityId: user.id,
        metadata: { role: user.role },
      });
      return user;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError("An account with this email already exists.");
    }
    throw error;
  }
}

/**
 * Checks an email and password at login.
 *
 * Returns the user when the credentials are correct and the account is
 * active, otherwise null. It never says WHY it failed: "unknown email",
 * "wrong password" and "suspended account" all look identical to the caller,
 * so the login form cannot be used to discover which emails are registered.
 */
export async function verifyCredentials(
  email: unknown,
  password: unknown,
): Promise<PublicUser | null> {
  const parsed = credentialsSchema.safeParse({ email, password });
  if (!parsed.success) return null;

  const user = await findUserForLogin(getPrisma(), parsed.data.email);

  // Always run one bcrypt comparison, even for unknown emails (see getDummyHash).
  const passwordMatches = await verifyPassword(
    parsed.data.password,
    user?.passwordHash ?? (await getDummyHash()),
  );

  if (!user || !passwordMatches || user.accountStatus !== "ACTIVE") return null;

  // Drop the hash before the user object leaves this function.
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
}
