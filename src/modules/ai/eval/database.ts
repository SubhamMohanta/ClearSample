import { execSync } from "node:child_process";

/**
 * A throwaway PostgreSQL database for one evaluation run, created next to
 * the development database (same server, new name) and dropped afterwards,
 * exactly like the integration tests do (tests/setup). The development data
 * is never read or changed.
 *
 * Which server: EVAL_DATABASE_ADMIN_URL, else TEST_DATABASE_ADMIN_URL (CI),
 * else DATABASE_URL from .env, which must point at this machine (the
 * pgvector Docker container from docker-compose.yml).
 */

export function resolveAdminUrl(env: NodeJS.ProcessEnv = process.env): URL {
  const explicit = env.EVAL_DATABASE_ADMIN_URL ?? env.TEST_DATABASE_ADMIN_URL;
  if (explicit) return new URL(explicit);

  const devUrl = env.DATABASE_URL;
  if (!devUrl) {
    throw new Error(
      "The AI eval needs PostgreSQL with pgvector. Run `docker compose up -d` and set DATABASE_URL in .env, " +
        "or set EVAL_DATABASE_ADMIN_URL.",
    );
  }
  const url = new URL(devUrl);
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error(
      `DATABASE_URL points at "${url.hostname}", not this machine. Set EVAL_DATABASE_ADMIN_URL to a disposable ` +
        "PostgreSQL server with pgvector to run the AI eval.",
    );
  }
  return url;
}

function withDatabase(url: URL, database: string): string {
  const copy = new URL(url);
  copy.pathname = `/${database}`;
  return copy.toString();
}

/** Runs one SQL statement through the Prisma CLI (no extra driver needed). */
function runSql(databaseUrl: string, sql: string): void {
  execSync("npx prisma db execute --stdin", {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    input: sql,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export type ThrowawayDatabase = { url: string; name: string; drop: () => void };

/** Creates a uniquely named database and applies every migration to it. */
export function createThrowawayDatabase(adminUrl: URL, prefix = "clearsample_eval"): ThrowawayDatabase {
  const serverUrl = withDatabase(adminUrl, "postgres");
  const name = `${prefix}_${Date.now()}_${process.pid}`;
  const url = withDatabase(adminUrl, name);

  try {
    runSql(serverUrl, `CREATE DATABASE "${name}" ENCODING 'UTF8' TEMPLATE template0`);
  } catch (error) {
    throw new Error(
      `Could not create the eval database on ${adminUrl.host}. Is PostgreSQL running (\`docker compose up -d\`)?\n` +
        String((error as { stderr?: Buffer }).stderr ?? error),
    );
  }

  const drop = () => runSql(serverUrl, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  try {
    execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  } catch (error) {
    drop();
    throw new Error(
      "Applying the migrations to the eval database failed. The server needs the pgvector extension " +
        "(use the pgvector/pgvector:pg16 image).\n" +
        String((error as { stderr?: Buffer }).stderr ?? error),
    );
  }
  return { url, name, drop };
}
