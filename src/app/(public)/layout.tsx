import type { ReactNode } from "react";
import { AiAssistant } from "@/components/features/ai/ai-assistant";
import { SiteFrame } from "@/components/layout/site-frame";

/**
 * Layout for public pages (landing, catalogue).
 * `(public)` is a route group: the parentheses keep it out of the URL, so
 * this folder's page.tsx is served at "/".
 *
 * The AI assistant's "Ask AI" button floats over every public page.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteFrame>{children}</SiteFrame>
      <AiAssistant />
    </>
  );
}
