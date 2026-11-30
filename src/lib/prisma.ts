import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "./env";

/**
 * The single shared database client.
 *
 * A PrismaClient owns a pool of database connections, so the app must create
 * exactly one and reuse it. In development Next.js reloads modules whenever a
 * file changes, which would create a new client (and a new pool) on every
 * save and eventually exhaust PostgreSQL's connection limit. Storing the
 * client on `globalThis` survives those reloads.
 *
 * The client is created on first use, not on import, so that importing this
 * file (for example during `next build`) never requires a database.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const adapter = new PrismaPg({ connectionString: getEnv().DATABASE_URL });
    globalForPrisma.prisma = new PrismaClient({ adapter });
  }
  return globalForPrisma.prisma;
}

/**
 * Either the normal client or the client of a running transaction.
 * Data-access functions take this as their first argument, so the same
 * function works both on its own and as one step of a transaction.
 */
export type DbClient = PrismaClient | Prisma.TransactionClient;

/** True when the database rejected a write because a unique value already exists. */
export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
