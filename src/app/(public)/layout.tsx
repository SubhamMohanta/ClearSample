import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

/**
 * Layout for public pages (landing, catalogue).
 * `(public)` is a route group: the parentheses keep it out of the URL, so
 * this folder's page.tsx is served at "/".
 *
 * Everything sits inside one framed grid; sections are rows of cells split by
 * ink rules. On phones the frame runs edge to edge.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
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
