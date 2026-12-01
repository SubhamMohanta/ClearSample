import type { ReactNode } from "react";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/**
 * The framed grid shared by public and auth pages: one bordered frame holding
 * the header, the page and the footer. On phones it runs edge to edge.
 */
export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col sm:p-4 lg:p-6">
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col border-ink bg-surface sm:border-2">
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
