import type { AccountStatus, Role } from "@/generated/prisma/enums";
import { DASHBOARD_BY_ROLE, ROUTES } from "./routes";

/** The parts of a user that decide where they may go. */
export type AccessUser = { role: Role; accountStatus: AccountStatus };

/**
 * Decides whether a visitor may open a role's workspace.
 *
 * Returns the path to send them to instead, or null when they may stay:
 *   - nobody signed in, or a suspended account  -> the login page
 *   - signed in with a different role           -> their own workspace
 *
 * Kept free of server code so it can be unit tested. The server-side guard
 * that calls it is `requireWorkspaceUser` in workspace-auth.ts.
 */
export function getWorkspaceRedirect(user: AccessUser | null, requiredRole: Role): string | null {
  if (!user || user.accountStatus !== "ACTIVE") return ROUTES.login;
  if (user.role !== requiredRole) return DASHBOARD_BY_ROLE[user.role];
  return null;
}
