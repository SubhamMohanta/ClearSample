"use client";

import { Toast } from "@heroui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { getQueryClient } from "@/lib/query-client";

/**
 * Client-side providers for the whole app, rendered once by the root layout.
 *
 * - ThemeProvider (next-themes): remembers the chosen theme and writes both
 *   the `.dark`/`.light` class and `data-theme` on <html> before the page
 *   paints, so there is no flash of the wrong theme. HeroUI reads either one.
 *   Light is the default; the system preference is deliberately not
 *   followed so the product looks the same for everyone until they choose.
 * - QueryClientProvider: the TanStack Query cache for API data.
 * - Toast.Provider: the region where `toast(...)` notifications appear.
 *
 * HeroUI v3 itself needs no provider.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const queryClient = getQueryClient();

  return (
    <ThemeProvider
      attribute={["class", "data-theme"]}
      defaultTheme="light"
      enableSystem={false}
      themes={["light", "dark"]}
      disableTransitionOnChange
    >
      <QueryClientProvider client={queryClient}>
        {children}
        <Toast.Provider placement="bottom end" />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
