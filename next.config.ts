import type { NextConfig } from "next";

/**
 * Security headers sent with every response.
 * These are sensible defaults for a JSON API; a Content-Security-Policy will be
 * added when the frontend exists, because it depends on what the pages load.
 */
const securityHeaders = [
  // Stop browsers from guessing a different content type than the one we send.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Forbid other sites from embedding ours in a frame (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  // Do not leak full URLs to other sites through the Referer header.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Turn off browser features the app never uses.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Do not advertise the framework in an "X-Powered-By" header.
  poweredByHeader: false,
  // Pin the project root to this folder, so Next.js does not pick up an
  // unrelated package-lock.json from a parent directory.
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
