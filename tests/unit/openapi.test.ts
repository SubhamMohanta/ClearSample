import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Keeps docs/openapi.yaml honest: every route file under src/app/api must be
 * documented, and every documented /api/v1 path must have a route file.
 * If you add an endpoint and forget the documentation, this test fails.
 */
const root = path.resolve(import.meta.dirname, "../..");
const apiDir = path.join(root, "src/app/api");
const spec = readFileSync(path.join(root, "docs/openapi.yaml"), "utf8");

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** Finds route.ts files and converts their folder to a URL like /api/v1/samples/{id}. */
function findRoutes(dir: string): { url: string; methods: string[] }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return findRoutes(fullPath);
    if (entry.name !== "route.ts") return [];

    const relative = path.relative(apiDir, dir).split(path.sep).join("/");
    const url = `/api/${relative}`.replace(/\[([^\].]+)\]/g, "{$1}");
    const source = readFileSync(fullPath, "utf8");
    const methods = HTTP_METHODS.filter((method) =>
      new RegExp(`export (const|async function|function) ${method}\\b`).test(source),
    );
    return [{ url, methods }];
  });
}

/** Returns the block of the spec that documents one path. */
function specBlockFor(url: string): string | null {
  const lines = spec.split("\n");
  const start = lines.findIndex((line) => line === `  ${url}:`);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {0,2}\S/.test(line));
  return rest.slice(0, end === -1 ? undefined : end).join("\n");
}

// The Auth.js catch-all route is documented by its concrete sub-paths instead.
const routes = findRoutes(apiDir).filter((route) => !route.url.includes("[...nextauth]"));

describe("docs/openapi.yaml", () => {
  it("finds the route files", () => {
    expect(routes.length).toBeGreaterThan(15);
  });

  it.each(routes)("documents $url with its methods", ({ url, methods }) => {
    const block = specBlockFor(url);

    expect(block, `${url} is missing from docs/openapi.yaml`).not.toBeNull();
    for (const method of methods) {
      expect(block, `${method} ${url} is not documented`).toMatch(
        new RegExp(`^    ${method.toLowerCase()}:`, "m"),
      );
    }
  });

  it("does not document /api/v1 paths that have no route", () => {
    const documented = [...spec.matchAll(/^ {2}(\/api\/v1\/\S+):$/gm)].map((match) => match[1]);
    const existing = routes.map((route) => route.url);

    expect(documented.filter((url) => !existing.includes(url as string))).toEqual([]);
  });

  it("documents the Auth.js sign-in and sign-out endpoints", () => {
    expect(specBlockFor("/api/auth/callback/credentials")).not.toBeNull();
    expect(specBlockFor("/api/auth/signout")).not.toBeNull();
    expect(specBlockFor("/api/auth/csrf")).not.toBeNull();
  });
});
