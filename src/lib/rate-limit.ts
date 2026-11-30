import { RateLimitError } from "./errors";

/**
 * A small in-memory rate limiter (fixed window).
 *
 * It counts requests per key (for example per IP address). Once a key reaches
 * the limit, further requests are refused until the window ends.
 *
 * LIMITATIONS - read before relying on this in production:
 *   - The counters live in this process's memory. With several server
 *     instances each one counts separately, so the real limit becomes
 *     (limit x instances). A restart also resets every counter.
 *   - Serverless platforms start many short-lived instances, which makes an
 *     in-memory limiter close to useless there.
 *   A production deployment needs a shared store (for example PostgreSQL or
 *   Redis) or rate limiting at the reverse proxy. This implementation is a
 *   zero-cost safeguard for local and single-instance use.
 */
type Bucket = { count: number; resetAt: number };

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

export type RateLimiter = {
  check: (key: string, now?: number) => RateLimitResult;
  reset: () => void;
};

const MAX_TRACKED_KEYS = 10_000;

export function createRateLimiter(options: { limit: number; windowMs: number }): RateLimiter {
  const buckets = new Map<string, Bucket>();

  return {
    check(key, now = Date.now()) {
      // Keep memory bounded: drop expired entries when the map grows large.
      if (buckets.size > MAX_TRACKED_KEYS) {
        for (const [bucketKey, bucket] of buckets) {
          if (bucket.resetAt <= now) buckets.delete(bucketKey);
        }
      }

      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + options.windowMs };
        buckets.set(key, bucket);
      }

      bucket.count += 1;

      return {
        allowed: bucket.count <= options.limit,
        retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
      };
    },
    reset() {
      buckets.clear();
    },
  };
}

/**
 * Identifies the caller by IP address.
 *
 * "x-forwarded-for" is set by the reverse proxy in front of the app. A client
 * can forge this header when there is no trusted proxy, so the limiter slows
 * down casual abuse but is not a guarantee.
 */
export function getClientKey(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return forwardedFor?.split(",")[0]?.trim() || "unknown";
}

/** Throws a 429 error when the caller has exceeded the limit. */
export function enforceRateLimit(limiter: RateLimiter, key: string): void {
  const result = limiter.check(key);
  if (!result.allowed) {
    throw new RateLimitError(result.retryAfterSeconds);
  }
}

// Limits for the sensitive endpoints, per IP address.
export const registerRateLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
export const loginRateLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
