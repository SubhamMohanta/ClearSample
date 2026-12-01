import type { AccountStatus, Role } from "@/generated/prisma/enums";
import { DEFAULT_AUTHENTICATED_ROUTE, withCallbackUrl } from "./redirect";
import { ROUTES } from "./routes";

/** The parts of a user that decide where they may go. */
export type AccessUser = { role: Role; accountStatus: AccountStatus };

/**
 * Decides whether a visitor may open a role's workspace.
 *
 * Returns the path to send them to instead, or null when they may stay:
 *   - nobody signed in, or a suspended account -> the login page, carrying
 *     `returnTo` as callbackUrl so they come back after signing in
 *   - signed in with a different role -> the catalogue (the shared home for
 *     every signed-in user), not an error page
 *
 * Kept free of server code so it can be unit tested. The server-side guard
 * that calls it is `requireWorkspaceUser` in workspace-auth.ts.
 */
export function getWorkspaceRedirect(
  user: AccessUser | null,
  requiredRole: Role,
  returnTo?: string,
): string | null {
  if (!user || user.accountStatus !== "ACTIVE") return withCallbackUrl(ROUTES.login, returnTo);
  if (user.role !== requiredRole) return DEFAULT_AUTHENTICATED_ROUTE;
  return null;
}
