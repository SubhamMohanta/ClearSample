"use client";

import { Sparkles } from "lucide-react";
import { useEffect } from "react";
import type { Role } from "@/generated/prisma/enums";
import { useCurrentUser } from "@/hooks/use-current-user";
import { AiAssistantDrawer } from "./ai-assistant-drawer";
import { useAiAssistant } from "./ai-assistant-provider";

/**
 * The floating "Ask AI" button and the assistant panel it opens. Rendered by
 * the public layout and by every workspace shell.
 *
 * `role` is passed by the workspace shells, which know it from the server;
 * public pages read the session in the browser. The role only picks the
 * starter questions: the server decides what each request may see.
 */
export function AiAssistant({ role }: { role?: Role }) {
  const session = useCurrentUser();
  const user = session.data ?? null;
  const { isOpen, setOpen, claimConversation } = useAiAssistant();

  useEffect(() => {
    if (!session.isPending) claimConversation(user?.id ?? "guest");
  }, [session.isPending, user?.id, claimConversation]);

  const effectiveRole = role ?? user?.role ?? null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className="no-print fixed end-4 bottom-4 z-40 inline-flex items-center gap-2 border-2 border-ink bg-signal-yellow px-4 py-3 caps text-on-signal shadow-[4px_4px_0_0_var(--ink)] outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-x-[4px] active:translate-y-[4px] active:shadow-none motion-reduce:transition-none sm:end-6 sm:bottom-6"
      >
        <Sparkles aria-hidden="true" className="size-4" />
        Ask AI
      </button>
      <AiAssistantDrawer role={effectiveRole} isGuest={!role && !user} />
    </>
  );
}
