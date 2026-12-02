import { execSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { TestProject } from "vitest/node";

/**
 * Runs once before all integration tests.
 *
 * It starts a brand-new PostgreSQL server in a temporary folder, on its own
 * port, applies the migrations, and deletes everything afterwards. The tests
 * therefore can never touch (or destroy) the development database in ./.data.
 */
const TEST_PORT = 54329;
const TEST_USER = "clearsample_test";
const TEST_PASSWORD = "clearsample_test";
const TEST_DATABASE = "clearsample_test";

export default async function setup(project: TestProject) {
  const databaseDir = await mkdtemp(path.join(os.tmpdir(), "clearsample-test-db-"));

  const server = new EmbeddedPostgres({
    databaseDir,
    user: TEST_USER,
    password: TEST_PASSWORD,
    port: TEST_PORT,
    persistent: false,
    // Same encoding as production and CI, also on Windows (see scripts/dev-db.mjs).
    initdbFlags: ["--encoding=UTF8"],
    // PostgreSQL 18 starts background "io worker" processes by default. On
    // Windows one of them can outlive the server and keep the port busy for
    // the next run. Synchronous IO does not use these workers.
    postgresFlags: ["-c", "io_method=sync"],
    onLog: () => {},
    onError: () => {},
  });

  await server.initialise();
  await server.start();
  await server.createDatabase(TEST_DATABASE);

  const databaseUrl = `postgresql://${TEST_USER}:${TEST_PASSWORD}@localhost:${TEST_PORT}/${TEST_DATABASE}`;

  try {
    // Build the tables exactly the way a real deployment does.
    execSync("npx prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: "pipe",
    });
  } catch (error) {
    await server.stop();
    await rm(databaseDir, { recursive: true, force: true });
    throw error;
  }

  project.provide("databaseUrl", databaseUrl);

  return async function teardown() {
    await server.stop();
    await rm(databaseDir, { recursive: true, force: true });
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
