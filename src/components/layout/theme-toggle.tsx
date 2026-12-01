"use client";

import { Button } from "@heroui/react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * True in the browser, false during server rendering.
 * The active theme is stored in the browser, so the server cannot know it;
 * rendering the real icon only after hydration avoids a mismatch.
 */
function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Switches between the light theme (default) and the dark theme. */
export function ThemeToggle() {
  const isClient = useIsClient();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <Button
      isIconOnly
      size="sm"
      variant="ghost"
      aria-label={isClient ? label : "Toggle theme"}
      isDisabled={!isClient}
      onPress={() => setTheme(isDark ? "light" : "dark")}
    >
      {isClient && isDark ? (
        <Sun aria-hidden="true" className="size-4" />
      ) : (
        <Moon aria-hidden="true" className="size-4" />
      )}
    </Button>
  );
}
