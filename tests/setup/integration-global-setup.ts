import { execSync } from "node:child_process";
import type { TestProject } from "vitest/node";

/**
 * Runs once before all integration tests.
 *
 * The migrations need the pgvector extension (the AI assistant's vector
 * search), which the embedded PostgreSQL binaries do not include. So the tests
 * use a PostgreSQL server that has it, and on that server they create a
 * brand-new, uniquely named database, apply the migrations, and drop the
 * database afterwards. The tests therefore never touch the development
 * database itself, only a temporary sibling of it.
 *
 * Which server:
 *   - TEST_DATABASE_ADMIN_URL, when set (CI sets it). Any database on the
 *     server works; it is only used to create and drop the test database.
 *   - Otherwise the server in DATABASE_URL from .env, which must be on this
 *     machine: the Docker container from docker-compose.yml
 *     (pgvector/pgvector:pg16). Start it with `docker compose up -d`.
 */
function resolveAdminUrl(): URL {
  const explicit = process.env.TEST_DATABASE_ADMIN_URL;
  if (explicit) return new URL(explicit);

  try {
    process.loadEnvFile();
  } catch {
    // No .env file.
  }
  const devUrl = process.env.DATABASE_URL;
  if (!devUrl) {
    throw new Error(
      "Integration tests need PostgreSQL with pgvector. Run `docker compose up -d` and set " +
        "DATABASE_URL in .env, or set TEST_DATABASE_ADMIN_URL.",
    );
  }
  const url = new URL(devUrl);
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error(
      `DATABASE_URL points at "${url.hostname}", not this machine. Set TEST_DATABASE_ADMIN_URL ` +
        "to a disposable PostgreSQL server with pgvector to run the integration tests.",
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

export default async function setup(project: TestProject) {
  const adminUrl = resolveAdminUrl();
  const serverUrl = withDatabase(adminUrl, "postgres");
  // Unique per run, so parallel runs and leftovers from a crash never collide.
  const testDatabase = `clearsample_test_${Date.now()}_${process.pid}`;
  const databaseUrl = withDatabase(adminUrl, testDatabase);

  try {
    runSql(serverUrl, `CREATE DATABASE "${testDatabase}" ENCODING 'UTF8' TEMPLATE template0`);
  } catch (error) {
    throw new Error(
      `Could not create the test database on ${adminUrl.host}. Is PostgreSQL running ` +
        "(`docker compose up -d`)?\n" + String((error as { stderr?: Buffer }).stderr ?? error),
    );
  }

  const dropDatabase = () => runSql(serverUrl, `DROP DATABASE IF EXISTS "${testDatabase}" WITH (FORCE)`);

  try {
    // Build the tables exactly the way a real deployment does.
    execSync("npx prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: "pipe",
    });
  } catch (error) {
    dropDatabase();
    throw new Error(
      "Applying the migrations to the test database failed. The server needs the pgvector " +
        "extension (use the pgvector/pgvector:pg16 image).\n" +
        String((error as { stderr?: Buffer }).stderr ?? error),
    );
  }

  project.provide("databaseUrl", databaseUrl);

  return async function teardown() {
    dropDatabase();
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
