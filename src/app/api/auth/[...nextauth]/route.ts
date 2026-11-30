import { toErrorResponse } from "@/lib/api-handler";
import { handlers } from "@/lib/auth";
import { enforceRateLimit, getClientKey, loginRateLimiter } from "@/lib/rate-limit";
import type { NextRequest } from "next/server";

/**
 * Auth.js endpoints (provided by the library):
 *   GET  /api/auth/csrf                  -> CSRF token needed for the POSTs below
 *   POST /api/auth/callback/credentials  -> sign in with email + password
 *   POST /api/auth/signout               -> sign out
 *   GET  /api/auth/session               -> raw Auth.js session
 *
 * These live under /api/auth (not /api/v1) because that is the path Auth.js
 * and its client helpers expect.
 */
export const GET = handlers.GET;

export async function POST(request: NextRequest): Promise<Response> {
  // Slow down password guessing: limit sign-in attempts per IP address.
  if (request.nextUrl.pathname.endsWith("/callback/credentials")) {
    try {
      enforceRateLimit(loginRateLimiter, getClientKey(request));
    } catch (error) {
      return toErrorResponse(error);
    }
  }
  return handlers.POST(request);
}
