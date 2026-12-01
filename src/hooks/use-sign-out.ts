"use client";

import { toast } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import { ROUTES } from "@/lib/routes";
import { SESSION_QUERY_KEY } from "./use-current-user";

/**
 * Signs the user out and returns them to the home page.
 *
 * Auth.js deletes the session cookie. The cached API data is then cleared so
 * nothing from this account stays in memory for the next person on the
 * device, and the server components are refreshed.
 */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isSigningOut, setSigningOut] = useState(false);

  const signOutNow = async () => {
    setSigningOut(true);
    try {
      await signOut({ redirect: false });
      queryClient.clear();
      queryClient.setQueryData(SESSION_QUERY_KEY, null);
      router.push(ROUTES.home);
      router.refresh();
    } catch {
      toast.danger("Couldn't sign out. Check your connection and try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return { signOut: signOutNow, isSigningOut };
}
