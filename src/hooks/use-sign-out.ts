"use client";

import { toast } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import { DEFAULT_LOGOUT_FROM_PROTECTED_ROUTE, isProtectedPath } from "@/lib/redirect";
import { SESSION_QUERY_KEY } from "./use-current-user";

/**
 * Signs the user out. Used by the site header and the workspace shell.
 *
 * Auth.js deletes the session cookie (without a full page reload). Then:
 *
 * - In a workspace (/producer, /rights-holder, /admin): the whole query cache
 *   is cleared and the user is sent to the catalogue, because the page they
 *   were on is no longer theirs to see.
 *
 * - On a public page (/samples, a sample page, /#how-it-works...): the user
 *   stays on the exact same URL; nothing navigates, so the query string and
 *   #hash are untouched. Every cached API result is still thrown away: data
 *   for pages not on screen is removed, and data on screen is reset and
 *   fetched again as a signed-out visitor. (A plain `clear()` would leave
 *   the components on screen showing the old account's data until they
 *   remounted.) `router.refresh()` re-renders the server components.
 *
 * Either way, nothing fetched for this account stays in memory for the next
 * person on the device. The toast is announced by screen readers.
 */
export function useSignOut() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [isSigningOut, setSigningOut] = useState(false);

  const signOutNow = async () => {
    setSigningOut(true);
    try {
      await signOut({ redirect: false });

      if (isProtectedPath(pathname)) {
        queryClient.clear();
        queryClient.setQueryData(SESSION_QUERY_KEY, null);
        router.push(DEFAULT_LOGOUT_FROM_PROTECTED_ROUTE);
        router.refresh();
      } else {
        queryClient.removeQueries({ type: "inactive" });
        queryClient.setQueryData(SESSION_QUERY_KEY, null);
        void queryClient.resetQueries({
          predicate: (query) => query.queryKey[0] !== SESSION_QUERY_KEY[0],
        });
        router.refresh();
      }

      toast.success("Signed out successfully.");
    } catch {
      toast.danger("Couldn't sign out. Check your connection and try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return { signOut: signOutNow, isSigningOut };
}
