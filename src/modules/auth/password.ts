import bcrypt from "bcrypt";
import { getEnv } from "@/lib/env";

/**
 * Password hashing with bcrypt.
 *
 * A hash is one-way: the password cannot be recovered from it. bcrypt also
 * mixes a random "salt" into every hash, so two users with the same password
 * get different hashes, and it is deliberately slow, which makes guessing
 * billions of passwords impractical for someone who steals the database.
 */
export function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, getEnv().BCRYPT_ROUNDS);
}

export function verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

let dummyHash: Promise<string> | undefined;

/**
 * A valid hash of a throwaway value.
 *
 * When someone logs in with an email that does not exist, we still compare
 * their password against this hash. Otherwise the response would come back
 * noticeably faster for unknown emails, and an attacker could use that timing
 * difference to find out which emails have accounts.
 */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(crypto.randomUUID());
  return dummyHash;
}
