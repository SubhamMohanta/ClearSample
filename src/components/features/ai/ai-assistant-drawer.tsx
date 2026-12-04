"use client";

import { Drawer } from "@heroui/react";
import { ArrowUp, Sparkles, Square, SquarePen } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { Role } from "@/generated/prisma/enums";
import { useAiAssistant } from "./ai-assistant-provider";
import { ConversationTurn } from "./assistant-message";
import { MESSAGE_LIMIT } from "./conversation";
import { starterPromptsFor } from "./starter-prompts";

export const AI_FOOTER_DISCLAIMER =
  "ClearSample AI provides discovery and workflow guidance only. It is not legal advice and never approves clearances automatically.";

const INTRO: Record<Role | "GUEST", string> = {
  GUEST: "Search the catalogue and learn how licensing works. Sign in to ask about your own requests.",
  PRODUCER: "Find samples, check your licensing requests and understand each offer.",
  RIGHTS_HOLDER: "Review incoming requests and learn how verification and licensing work.",
  ADMIN: "Look up how verification and the licensing workflow are meant to behave.",
};

/** Phones get a full-width panel; the breakpoint matches Tailwind's `sm`. */
const PHONE_QUERY = "(max-width: 639px)";

/**
 * The assistant's slide-over panel.
 *
 * Accessibility comes mostly from HeroUI's Drawer (React Aria's Modal and
 * Dialog): focus moves into the panel and is trapped there, Escape and a
 * backdrop tap close it, and focus returns to the button that opened it.
 * The panel is role="dialog" and labelled by its heading (aria-labelledby).
 * React Aria hides everything outside with aria-hidden instead of setting
 * aria-modal (a Safari workaround); aria-modal="true" is added here as well,
 * so assistive technology that relies on it also treats the panel as modal.
 */
export function AiAssistantDrawer({ role, isGuest }: { role: Role | null; isGuest: boolean }) {
  const { isOpen, setOpen, chat } = useAiAssistant();
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  const inputId = useId();
  const counterId = useId();
  const disclaimerId = useId();
  const prompts = starterPromptsFor(role);

  useEffect(() => {
    if (isOpen) markerRef.current?.closest('[role="dialog"]')?.setAttribute("aria-modal", "true");
  }, [isOpen]);

  // Keep the newest text in view while it streams in. No smooth scrolling, so
  // there is no motion to reduce.
  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [chat.turns]);

  const submit = (text: string) => {
    if (!text.trim() || chat.isStreaming) return;
    chat.send(text);
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter adds a line; never while an input method is composing.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit(draft);
    }
  };

  /** Following a source link closes the panel on phones, where it covers the page. */
  const closeOnPhone = () => {
    if (window.matchMedia(PHONE_QUERY).matches) setOpen(false);
  };

  return (
    <Drawer.Backdrop isOpen={isOpen} onOpenChange={setOpen}>
      <Drawer.Content placement="right">
        <Drawer.Dialog className="flex h-full w-full max-w-full flex-col p-0 sm:w-[440px] sm:max-w-[440px]">
          <span ref={markerRef} hidden />

          <div className="flex h-16 shrink-0 items-stretch border-b-2 border-ink">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 px-5">
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center border-2 border-ink bg-signal-yellow text-on-signal"
              >
                <Sparkles className="size-4" />
              </span>
              <Drawer.Heading className="truncate text-display text-2xl text-foreground">ClearSample AI</Drawer.Heading>
            </div>
            <button
              type="button"
              onClick={chat.reset}
              disabled={chat.turns.length === 0}
              className="flex items-center gap-2 border-s-2 border-ink px-4 caps outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface disabled:pointer-events-none disabled:text-muted motion-reduce:transition-none"
            >
              <SquarePen aria-hidden="true" className="size-4" />
              New chat
            </button>
            <div className="flex items-center border-s-2 border-ink px-2">
              <Drawer.CloseTrigger aria-label="Close ClearSample AI" className="static" />
            </div>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
            {chat.turns.length === 0 ? (
              <div className="space-y-6">
                <div className="space-y-2">
                  <p className="text-display text-3xl text-foreground">Ask about samples and licensing</p>
                  <p className="text-sm leading-relaxed text-muted">{INTRO[role ?? "GUEST"]}</p>
                </div>
                <div className="space-y-2">
                  <h3 className="caps text-muted">Try asking</h3>
                  <ul className="flex flex-wrap gap-2">
                    {prompts.map((prompt) => (
                      <li key={prompt}>
                        <button
                          type="button"
                          onClick={() => submit(prompt)}
                          className="border-2 border-ink bg-surface px-3 py-2 text-start text-sm font-medium shadow-[3px_3px_0_0_var(--ink)] outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface active:translate-x-[3px] active:translate-y-[3px] active:shadow-none motion-reduce:transition-none"
                        >
                          {prompt}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <ol aria-label="Conversation" className="space-y-6">
                {chat.turns.map((turn) => (
                  <li key={turn.id}>
                    <ConversationTurn
                      turn={turn}
                      isGuest={isGuest}
                      onRetry={chat.retry}
                      onNavigate={turn.role === "assistant" ? closeOnPhone : () => {}}
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Progress for screen readers: guardrails, tool calls, "Answer ready". */}
          <div aria-live="polite" aria-atomic="true" className="sr-only">
            {chat.announcement}
          </div>

          <form
            className="shrink-0 border-t-2 border-ink"
            onSubmit={(event) => {
              event.preventDefault();
              submit(draft);
            }}
          >
            <label htmlFor={inputId} className="sr-only">
              Message ClearSample AI
            </label>
            <textarea
              id={inputId}
              // The composer is the natural first stop when the panel opens.
              // biome-ignore lint/a11y/noAutofocus: focus is moved into a dialog the user just opened.
              autoFocus
              rows={2}
              maxLength={MESSAGE_LIMIT}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask about samples, rights or your requests…"
              aria-describedby={`${counterId} ${disclaimerId}`}
              className="block max-h-40 min-h-16 w-full resize-none bg-surface px-5 py-3 text-sm text-foreground outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ink"
            />
            <div className="flex items-stretch border-t-2 border-ink">
              <span id={counterId} className="flex items-center px-5 font-data text-xs text-muted">
                <span className="sr-only">Characters used: </span>
                {draft.length}/{MESSAGE_LIMIT}
              </span>
              {chat.isStreaming ? (
                <button
                  type="button"
                  onClick={chat.stop}
                  className="ms-auto flex items-center gap-2 border-s-2 border-ink bg-signal-red px-5 py-3 caps text-on-signal outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface motion-reduce:transition-none"
                >
                  <Square aria-hidden="true" className="size-3.5 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="ms-auto flex items-center gap-2 border-s-2 border-ink bg-ink px-5 py-3 caps text-surface outline-none transition-colors hover:bg-signal-yellow hover:text-on-signal focus-visible:bg-signal-yellow focus-visible:text-on-signal disabled:pointer-events-none disabled:bg-default disabled:text-muted motion-reduce:transition-none"
                >
                  Send
                  <ArrowUp aria-hidden="true" className="size-4" />
                </button>
              )}
            </div>
          </form>

          <p
            id={disclaimerId}
            className="shrink-0 border-t-2 border-ink bg-surface-secondary px-5 py-3 text-xs leading-relaxed text-muted"
          >
            {AI_FOOTER_DISCLAIMER}
          </p>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
}
