/**
 * Next.js calls `register` once when the server starts.
 * Validating the environment here makes a misconfigured server fail
 * immediately, instead of on the first request that needs a missing value.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("./lib/env");
    getEnv();
  }
}
