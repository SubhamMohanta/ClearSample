import path from "node:path";
import { defineConfig } from "vitest/config";

// Integration tests: run against a real, temporary PostgreSQL database (with
// pgvector) that is created before the tests and dropped afterwards
// (see tests/setup). Needs `docker compose up -d` locally.
// Run with `npm run test:integration`.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts", "tests/ai/integration/**/*.test.ts"],
    globalSetup: ["tests/setup/integration-global-setup.ts"],
    setupFiles: ["tests/setup/integration-env.ts"],
    // All files share one database, so they run one after another.
    fileParallelism: false,
    // next-auth imports "next/server" without a file extension, which Node's
    // own module loader rejects. Letting Vitest process the package fixes it.
    server: { deps: { inline: ["next-auth"] } },
    // Starting PostgreSQL for the first time can take a while.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
