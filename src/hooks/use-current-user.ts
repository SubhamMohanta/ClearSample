"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient, type Serialized } from "@/lib/api-client";
import type { PublicUser } from "@/modules/users/users.repository";

/** The signed-in user as the browser sees it (dates arrive as strings). */
export type SessionUser = Serialized<PublicUser>;

export const SESSION_QUERY_KEY = ["auth", "session"] as const;

/** Asks the server who is signed in. Suspended accounts are treated as signed out. */
export async function fetchSessionUser(): Promise<SessionUser | null> {
  const data = await apiClient.get<{ user: SessionUser | null }>("/api/v1/auth/session");
  return data.user?.accountStatus === "ACTIVE" ? data.user : null;
}

/**
 * The signed-in user for client components such as the site header.
 * `data` is null when nobody is signed in.
 *
 * This only decides what to SHOW. Protected pages check the session again on
 * the server, and the API checks it on every request.
 */
export function useCurrentUser() {
  return useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: fetchSessionUser,
    staleTime: 60_000,
  });
}
