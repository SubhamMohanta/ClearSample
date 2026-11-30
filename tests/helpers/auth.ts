import { type Mock, vi } from "vitest";
import { auth } from "@/lib/auth";

// `auth` is replaced by a mock in tests/setup/integration-env.ts.
const authMock = auth as unknown as Mock;

/** Makes the following requests behave as if `user` were logged in. */
export function loginAs(user: { id: string }): void {
  authMock.mockResolvedValue({
    user: { id: user.id },
    expires: new Date(Date.now() + 60_000).toISOString(),
  });
}

/** Makes the following requests anonymous. */
export function logout(): void {
  // login-flow.test.ts uses the real Auth.js, where there is nothing to reset.
  if (!vi.isMockFunction(auth)) return;
  authMock.mockResolvedValue(null);
}

/** Simulates a session cookie that points at a user id that does not exist. */
export function loginAsUnknownUser(): void {
  loginAs({ id: crypto.randomUUID() });
}

export { vi };
