import type { ReactNode } from "react";
import { SiteFrame } from "@/components/layout/site-frame";

/**
 * Layout for /login and /register. Same frame as the public site, so moving
 * between the landing page and the forms feels like one place.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return <SiteFrame>{children}</SiteFrame>;
}
