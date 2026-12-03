import { inject, vi } from "vitest";

/**
 * Runs inside every integration test file, before the file's own imports.
 */

// Point the application at the temporary test database.
process.env.DATABASE_URL = inject("databaseUrl");
process.env.AUTH_SECRET = "integration-test-secret-0123456789abcdef";
// The lowest bcrypt cost keeps the tests fast. The app only accepts a value
// this low when NODE_ENV is "test".
process.env.BCRYPT_ROUNDS = "4";
// The AI assistant always uses the offline mock in tests: no network, no API
// key, no cost, even when a real key is set in .env.
process.env.AI_PROVIDER = "mock";
delete process.env.GEMINI_API_KEY;

/**
 * Replace Auth.js with a stand-in.
 *
 * The real `auth()` reads the session cookie of the current HTTP request,
 * which does not exist when a test calls a route handler directly. The tests
 * instead say who is logged in with `loginAs(user)` (see tests/helpers/auth.ts).
 * Everything after that point is real: the user is loaded from the database
 * and every role and ownership check runs exactly as in production.
 */
vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => null),
  handlers: {},
  signIn: vi.fn(),
  signOut: vi.fn(),
}));
