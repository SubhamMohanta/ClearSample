"use client";

import { Button } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import NextLink from "next/link";
import { ROUTES } from "@/lib/routes";

/**
 * Shown when a workspace fails to load (for example, the database is
 * unreachable while checking the session). Access denials are redirects, not
 * errors, so they never land here.
 */
export default function WorkspaceError({
  retry,
}: {
  error: Error & { digest?: string };
  /** Re-fetches and re-renders the workspace (Next.js 16.3+). */
  retry: () => void;
}) {
  return (
    <main id="main-content" tabIndex={-1} className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md border-2 border-ink bg-surface shadow-[var(--shadow-hard)]">
        <p className="border-b-2 border-ink bg-signal-red px-5 py-3 caps text-on-signal">Error</p>
        <div className="space-y-4 p-5 sm:p-8">
          <h1 className="text-display text-5xl">Workspace didn&apos;t load.</h1>
          <p className="text-sm text-muted">
            Something went wrong on our side. Try again in a moment.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onPress={retry}>Try again</Button>
            <NextLink href={ROUTES.home} className={buttonVariants({ variant: "secondary" })}>
              Back to home
            </NextLink>
          </div>
        </div>
      </div>
    </main>
  );
}
