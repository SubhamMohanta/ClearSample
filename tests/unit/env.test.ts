import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const VALID_URL = "postgresql://user:super-secret-password@localhost:5432/clearsample";
const VALID_SECRET = "0123456789abcdef0123456789abcdef";
const valid = { DATABASE_URL: VALID_URL, AUTH_SECRET: VALID_SECRET };

describe("parseEnv", () => {
  it("accepts a valid configuration", () => {
    const env = parseEnv({ ...valid, NODE_ENV: "production" });

    expect(env.NODE_ENV).toBe("production");
    expect(env.DATABASE_URL).toBe(VALID_URL);
  });

  it("applies defaults for NODE_ENV and BCRYPT_ROUNDS", () => {
    const env = parseEnv(valid);

    expect(env.NODE_ENV).toBe("development");
    expect(env.BCRYPT_ROUNDS).toBe(12);
  });

  it("rejects a missing DATABASE_URL and names the variable", () => {
    expect(() => parseEnv({ AUTH_SECRET: VALID_SECRET })).toThrow(/DATABASE_URL: is required/);
  });

  it("rejects an empty DATABASE_URL", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a connection string for another database engine", () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: "mysql://user:pw@localhost:3306/db" })).toThrow(
      /must be a PostgreSQL connection string/,
    );
  });

  it("rejects an unknown NODE_ENV", () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
  });

  it("rejects a missing or short AUTH_SECRET", () => {
    expect(() => parseEnv({ DATABASE_URL: VALID_URL })).toThrow(/AUTH_SECRET: is required/);
    expect(() => parseEnv({ ...valid, AUTH_SECRET: "replace-me" })).toThrow(
      /AUTH_SECRET: must be at least 32 characters/,
    );
  });

  it("reads BCRYPT_ROUNDS as a number", () => {
    expect(parseEnv({ ...valid, BCRYPT_ROUNDS: "13" }).BCRYPT_ROUNDS).toBe(13);
    expect(() => parseEnv({ ...valid, BCRYPT_ROUNDS: "fast" })).toThrow(/BCRYPT_ROUNDS/);
  });

  it("allows weak hashing only in tests", () => {
    expect(parseEnv({ ...valid, NODE_ENV: "test", BCRYPT_ROUNDS: "4" }).BCRYPT_ROUNDS).toBe(4);
    expect(() => parseEnv({ ...valid, NODE_ENV: "production", BCRYPT_ROUNDS: "4" })).toThrow(
      /at least 10 outside of tests/,
    );
  });

  it("reports every problem at once", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*AUTH_SECRET/);
  });

  it("never includes the rejected values in the error message", () => {
    try {
      parseEnv({
        DATABASE_URL: "mysql://user:super-secret-password@localhost:3306/db",
        AUTH_SECRET: "short-secret",
      });
      expect.unreachable("parseEnv should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain("super-secret-password");
      expect((error as Error).message).not.toContain("short-secret");
    }
  });
});
