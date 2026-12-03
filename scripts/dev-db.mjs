// Starts a local PostgreSQL server for development.
//
// This machine has neither PostgreSQL nor Docker installed, so we use the
// "embedded-postgres" package: it downloads the real PostgreSQL binaries into
// node_modules and runs them as a normal process. No installer, no admin
// rights, no cost. The data lives in ./.data/postgres (ignored by git).
//
// Usage: npm run db:start   (keep it running; press Ctrl+C to stop)
//
// If you later install PostgreSQL or Docker, you do not need this script:
// just point DATABASE_URL at that server instead.
//
// NOTE: these binaries do not include the pgvector extension, which the
// migrations need since add_ai_rag_and_usage_logs (the AI assistant's vector
// search). Use `docker compose up -d` (pgvector/pgvector:pg16) instead.

import { existsSync } from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

try {
  process.loadEnvFile();
} catch {
  // No .env file; DATABASE_URL may still come from the environment.
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error('DATABASE_URL is not set. Copy ".env.example" to ".env" first.');
  process.exit(1);
}

const url = new URL(rawUrl);
const host = url.hostname;
if (host !== "localhost" && host !== "127.0.0.1") {
  console.error(
    `DATABASE_URL points at "${host}", not this machine. ` +
      "This script only starts a local development database.",
  );
  process.exit(1);
}

const databaseName = decodeURIComponent(url.pathname.slice(1));
const port = Number(url.port || 5432);
const databaseDir = path.resolve(".data", "postgres");

const server = new EmbeddedPostgres({
  databaseDir,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  port,
  persistent: true,
  // Without this, Windows creates the cluster in its legacy code page
  // (WIN1252), which cannot store emoji or non-Latin text such as Hindi, and
  // every save containing them fails. Hosted PostgreSQL is UTF-8; match it.
  initdbFlags: ["--encoding=UTF8"],
  // PostgreSQL 18 starts background "io worker" processes by default. On
  // Windows one of them can outlive the server after Ctrl+C and keep the port
  // busy. Synchronous IO does not use these workers.
  postgresFlags: ["-c", "io_method=sync"],
  onLog: () => {},
  onError: (message) => console.error(String(message)),
});

// PG_VERSION exists once a data directory has been initialised.
const isFirstRun = !existsSync(path.join(databaseDir, "PG_VERSION"));
if (isFirstRun) {
  console.log("First run: creating the PostgreSQL data directory...");
  await server.initialise();
}

await server.start();

if (isFirstRun) {
  await server.createDatabase(databaseName);
  console.log(`Created database "${databaseName}".`);
}

// A data directory created before the UTF-8 fix keeps its old encoding.
try {
  const client = server.getPgClient(databaseName);
  await client.connect();
  const { rows } = await client.query(
    "SELECT pg_encoding_to_char(encoding) AS encoding FROM pg_database WHERE datname = current_database()",
  );
  await client.end();
  const encoding = rows[0]?.encoding;
  if (encoding && encoding !== "UTF8") {
    console.warn(
      [
        "",
        `WARNING: this local database uses the ${encoding} encoding, not UTF-8.`,
        "Text with emoji or non-Latin characters cannot be saved in it.",
        "To recreate it as UTF-8 (this deletes local development data):",
        "  1. stop this script (Ctrl+C)",
        "  2. delete the .data/postgres folder",
        "  3. npm run db:start, then npm run db:deploy and npm run db:seed",
        "",
      ].join("\n"),
    );
  }
} catch {
  // The check is only advice; never block startup on it.
}

console.log(`PostgreSQL is running on localhost:${port} (database "${databaseName}").`);
console.log("Press Ctrl+C to stop.");

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log("\nStopping PostgreSQL...");
  await server.stop();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
