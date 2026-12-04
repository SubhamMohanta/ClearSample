"use client";

import { Button } from "@heroui/react";
import {
  BookOpen,
  Check,
  CircleSlash,
  FileText,
  ListChecks,
  LogIn,
  RotateCcw,
  Search,
  TriangleExclamationPoint,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { AuthLink } from "@/components/layout/auth-link";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { CitationCards } from "./citation-cards";
import { type AssistantTurn, type ChatError, needsSignIn, type ToolActivity, type Turn } from "./conversation";
import { MessageText } from "./message-text";

const TOOL_ICONS: Record<string, ReactNode> = {
  search_samples: <Search className="size-3.5" />,
  get_my_licensing_requests: <ListChecks className="size-3.5" />,
  explain_licensing_workflow: <BookOpen className="size-3.5" />,
  summarize_request_terms: <FileText className="size-3.5" />,
};

/** Compact pills for the lookups the assistant ran ("Searched catalogue"). */
function ToolActivityPills({ activities }: { activities: ToolActivity[] }) {
  if (activities.length === 0) return null;
  return (
    <ul aria-label="Assistant activity" className="flex flex-wrap gap-1.5">
      {activities.map((activity, index) => (
        <li
          key={`${activity.name}-${index}`}
          className={`inline-flex items-center gap-1.5 border px-2 py-1 font-data text-[0.6875rem] font-bold uppercase tracking-wider ${
            activity.status === "failed" ? "border-dashed border-ink text-muted" : "border-ink text-foreground"
          }`}
        >
          <span aria-hidden="true">{TOOL_ICONS[activity.name] ?? <Search className="size-3.5" />}</span>
          {activity.label}
          <span aria-hidden="true">
            {activity.status === "started" ? (
              <span className="inline-block size-1.5 animate-pulse bg-signal-yellow motion-reduce:animate-none" />
            ) : activity.status === "completed" ? (
              <Check className="size-3" />
            ) : (
              <X className="size-3" />
            )}
          </span>
          <span className="sr-only">
            {activity.status === "started" ? "(running)" : activity.status === "failed" ? "(no result)" : "(done)"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function errorTitle(error: ChatError): string {
  if (error.status === 429) return "AI quota reached";
  if (error.status === 503) return "Assistant temporarily overloaded";
  if (error.status === 0) return "Connection interrupted";
  return "Something went wrong";
}

/** An inline banner for 429 / 503 / network failures, with a retry button. */
function ErrorBanner({ error, onRetry }: { error: ChatError; onRetry: () => void }) {
  const wait =
    error.status === 429
      ? error.retryAfterSeconds
        ? ` You can try again in about ${error.retryAfterSeconds} second${error.retryAfterSeconds === 1 ? "" : "s"}.`
        : " The free usage tier resets shortly."
      : "";
  return (
    <div role="alert" className="flex gap-3 border-2 border-ink bg-signal-yellow px-3 py-3 text-on-signal">
      <TriangleExclamationPoint aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="caps">{errorTitle(error)}</p>
        <p className="text-sm leading-relaxed">
          {error.message}
          {wait}
        </p>
        <Button size="sm" variant="secondary" onPress={onRetry}>
          <RotateCcw aria-hidden="true" className="size-3.5" />
          Try again
        </Button>
      </div>
    </div>
  );
}

function SignInPrompt({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="flex gap-3 border-2 border-dashed border-ink px-3 py-3">
      <LogIn aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-2 text-sm">
        <p className="leading-relaxed">
          Licensing requests are private. Sign in to ask about your own requests and offers.
        </p>
        <AuthLink
          to="login"
          onClick={onNavigate}
          className="inline-flex items-center gap-2 border-2 border-ink bg-ink px-3 py-1.5 caps text-surface outline-none transition-colors hover:bg-surface hover:text-foreground focus-visible:bg-surface focus-visible:text-foreground motion-reduce:transition-none"
        >
          Sign in
        </AuthLink>
      </div>
    </div>
  );
}

function AssistantBlock({
  turn,
  isGuest,
  onRetry,
  onNavigate,
}: {
  turn: AssistantTurn;
  isGuest: boolean;
  onRetry: (turnId: string) => void;
  onNavigate: () => void;
}) {
  const isStreaming = turn.state === "streaming";
  return (
    <article aria-label="ClearSample AI" aria-busy={isStreaming} className="space-y-3">
      <ToolActivityPills activities={turn.activities} />

      {turn.text ? (
        <div className="text-sm leading-relaxed text-foreground">
          <MessageText text={turn.text} />
          {isStreaming && (
            <span
              aria-hidden="true"
              className="ms-0.5 inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-foreground motion-reduce:animate-none"
            />
          )}
        </div>
      ) : isStreaming ? (
        // The live region announces progress; this copy is only visual.
        <span aria-hidden="true">
          <BrutalistLoader variant="inline" size="sm" label={turn.statusMessage ?? "Thinking..."} />
        </span>
      ) : null}

      {turn.safety?.blocked && (
        <p className="inline-flex items-center gap-1.5 font-data text-[0.6875rem] font-bold uppercase tracking-wider text-muted">
          <CircleSlash aria-hidden="true" className="size-3.5" />
          Blocked by ClearSample guardrails
        </p>
      )}

      {turn.state === "stopped" && (
        <p className="font-data text-[0.6875rem] font-bold uppercase tracking-wider text-muted">Stopped</p>
      )}

      {turn.state === "error" && turn.error && <ErrorBanner error={turn.error} onRetry={() => onRetry(turn.id)} />}

      {turn.state === "done" && needsSignIn(turn, isGuest) && <SignInPrompt onNavigate={onNavigate} />}

      {turn.state === "done" && <CitationCards citations={turn.citations} onNavigate={onNavigate} />}
    </article>
  );
}

export function ConversationTurn({
  turn,
  isGuest,
  onRetry,
  onNavigate,
}: {
  turn: Turn;
  isGuest: boolean;
  onRetry: (turnId: string) => void;
  onNavigate: () => void;
}) {
  if (turn.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words border-2 border-ink bg-signal-yellow px-3 py-2 text-sm text-on-signal shadow-[3px_3px_0_0_var(--ink)]">
          <span className="sr-only">You asked: </span>
          {turn.text}
        </p>
      </div>
    );
  }
  return <AssistantBlock turn={turn} isGuest={isGuest} onRetry={onRetry} onNavigate={onNavigate} />;
}
