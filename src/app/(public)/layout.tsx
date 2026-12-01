import type { ReactNode } from "react";
import { SiteFrame } from "@/components/layout/site-frame";

/**
 * Layout for public pages (landing, catalogue).
 * `(public)` is a route group: the parentheses keep it out of the URL, so
 * this folder's page.tsx is served at "/".
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <SiteFrame>{children}</SiteFrame>;
}
