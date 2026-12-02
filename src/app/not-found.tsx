import { buttonVariants } from "@heroui/styles";
import type { Metadata } from "next";
import NextLink from "next/link";
import { LogoMark } from "@/components/layout/logo";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Page not found" };

/** Shown for any URL that has no page (including pages still to be built). */
export default function NotFound() {
  return (
    <main id="main-content" tabIndex={-1} className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md border-2 border-ink bg-surface shadow-[var(--shadow-hard)]">
        <div className="flex items-center justify-between border-b-2 border-ink px-5 py-3">
          <LogoMark className="size-7" />
          <span className="font-data text-xs text-muted">404</span>
        </div>
        <div className="space-y-4 p-5 sm:p-8">
          <h1 className="text-display text-6xl">Not built yet.</h1>
          <p className="text-sm text-muted">
            The address may be wrong, or this part of ClearSample has not been built yet.
          </p>
          <NextLink href={ROUTES.home} className={buttonVariants({ variant: "secondary" })}>
            Back to home
          </NextLink>
        </div>
      </div>
    </main>
  );
}
