import { z } from "zod";

/**
 * Environment variable validation.
 *
 * Every setting the server reads from the environment is declared here. If a
 * value is missing or malformed the app refuses to start with a clear message,
 * instead of failing later with a confusing error in the middle of a request.
 *
 * Rule for the rest of the codebase: never read `process.env` directly.
 * Call `getEnv()` so that every value is validated and typed.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string({ error: "is required" })
      .min(1, "is required")
      .refine(
        (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
        "must be a PostgreSQL connection string starting with postgresql://",
      ),
    // Auth.js reads AUTH_SECRET from the environment by itself. It is validated
    // here so that a missing or weak secret stops the server at startup.
    AUTH_SECRET: z
      .string({ error: "is required" })
      .min(32, "must be at least 32 characters long"),
    // bcrypt work factor: each +1 doubles the time needed to hash a password.
    BCRYPT_ROUNDS: z.coerce
      .number({ error: "must be a number" })
      .int("must be a whole number")
      .min(4, "must be at least 4")
      .max(15, "must be at most 15")
      .default(12),
  })
  .superRefine((env, context) => {
    // Fast, weak hashing is only acceptable for automated tests.
    if (env.NODE_ENV !== "test" && env.BCRYPT_ROUNDS < 10) {
      context.addIssue({
        code: "custom",
        path: ["BCRYPT_ROUNDS"],
        message: "must be at least 10 outside of tests",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Validates a set of environment variables and returns the typed result.
 * Exported separately from `getEnv` so tests can pass in their own values.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    // List only the variable names and what is wrong with them. The values
    // are never included, because they may be secrets.
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }

  return result.data;
}

let cachedEnv: Env | undefined;

/** Returns the validated environment, validating it on first use. */
export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}
