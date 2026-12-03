import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests: fast, no database, no network. Run with `npm test`.
// The AI unit tests use the offline MockAiProvider only.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/ai/unit/**/*.test.ts"],
  },
});
