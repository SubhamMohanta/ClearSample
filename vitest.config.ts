import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests: fast, no database, no network. Run with `npm test`.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
