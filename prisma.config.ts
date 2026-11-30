import { defineConfig } from "prisma/config";

// The Prisma CLI does not read ".env" on its own, so load it with Node's
// built-in loader. A missing file is fine (for example in CI, where the
// variables are set directly), so the error is ignored.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on variables already present in the environment.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Empty when unset so that `prisma generate` (which never connects) still
    // works; commands that do connect fail with a clear message instead.
    url: process.env.DATABASE_URL ?? "",
  },
});
