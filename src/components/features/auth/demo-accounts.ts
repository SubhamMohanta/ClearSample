/*
 * Accounts created by the development seed script (prisma/seed.ts, run with
 * `npm run db:seed`). They share one password that is published in the repo,
 * so they must never exist on a real deployment. Keep this list in sync with
 * the seed file.
 */
export const DEMO_PASSWORD = "clearsample-dev-password";

export const DEMO_ACCOUNTS = [
  { role: "Producer", email: "producer@clearsample.test", note: "Requests clearance" },
  { role: "Rights holder", email: "label@clearsample.test", note: "Verified label" },
  { role: "Rights holder", email: "newlabel@clearsample.test", note: "Unverified label" },
  { role: "Admin", email: "admin@clearsample.test", note: "Reviews and moderates" },
] as const;

/**
 * Shown in development, or in a production build when explicitly enabled
 * with NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS=true (for a local demo of `npm start`).
 */
export const SHOW_DEMO_ACCOUNTS =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS === "true";
