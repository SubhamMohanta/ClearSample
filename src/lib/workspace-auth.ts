import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/generated/prisma/enums";
import { type AuthUser, getCurrentUser } from "@/modules/auth/session";
import { ROUTES } from "./routes";
import { getWorkspaceRedirect } from "./workspace-access";

/*
 * Server-only helpers for pages and layouts. (They read the session cookie and
 * the database, so importing this file into a client component fails the build.)
 */

/**
 * The signed-in user, or null. Suspended accounts count as signed out.
 *
 * `cache` makes the database lookup run once per request even when a layout
 * and its page both ask for the user.
 */
export const getSignedInUser = cache(async (): Promise<AuthUser | null> => {
  const user = await getCurrentUser();
  return user?.accountStatus === "ACTIVE" ? user : null;
});

/**
 * Guards a role's workspace. Returns the user when they may stay; otherwise
 * redirects (to /login, or to the workspace that matches their role).
 *
 * Call it in the workspace layout AND in every page: Next.js does not re-run
 * a layout when navigating between its pages, so the page-level call is what
 * guarantees the check on every route.
 */
export async function requireWorkspaceUser(role: Role): Promise<AuthUser> {
  const user = await getSignedInUser();
  if (!user) redirect(ROUTES.login);

  const target = getWorkspaceRedirect(user, role);
  if (target) redirect(target);

  return user;
}
