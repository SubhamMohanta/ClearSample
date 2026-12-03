import { afterAll, beforeEach } from "vitest";
import { getPrisma } from "@/lib/prisma";
import { loginRateLimiter, registerRateLimiter } from "@/lib/rate-limit";
import { logout } from "./auth";

const TABLES = [
  "ai_usage_logs",
  "knowledge_chunks",
  "audit_logs",
  "disputes",
  "licenses",
  "offers",
  "licensing_requests",
  "samples",
  "genres",
  "rights_verifications",
  "producer_profiles",
  "rights_holder_profiles",
  "users",
];

/** Empties every table so that each test starts from a known, blank state. */
export async function resetDatabase(): Promise<void> {
  const tableList = TABLES.map((table) => `"${table}"`).join(", ");
  await getPrisma().$executeRawUnsafe(`TRUNCATE TABLE ${tableList} CASCADE`);
}

/**
 * Call once at the top of a test file. Before every test it empties the
 * database, logs out and resets the rate limiters, so no test can affect
 * another. After the file it closes the database connections.
 */
export function useCleanDatabase(): void {
  beforeEach(async () => {
    await resetDatabase();
    logout();
    registerRateLimiter.reset();
    loginRateLimiter.reset();
  });

  afterAll(async () => {
    await getPrisma().$disconnect();
  });
}
