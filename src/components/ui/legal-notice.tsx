import { Scale } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Standard copyright and legal disclaimers, written once so every page uses
 * the same wording. Keep them short and factual: they inform, they do not
 * frighten.
 */
export const LEGAL_COPY = {
  splitRights:
    "Master recording rights and publishing (composition) rights can belong to different " +
    "parties. Check which rights a listing covers before you rely on it.",
  silenceIsNotConsent:
    "An unanswered or pending request does not grant permission. Only an approved request " +
    "creates a license record.",
  verification:
    "A Verified badge means an admin reviewed the rights holder's ownership evidence. " +
    "Unverified claims are always labelled as unverified.",
  notLegalAdvice:
    "ClearSample records licensing workflows. It is not a law firm and its records are not a " +
    "substitute for independent legal advice.",
} as const;

type LegalNoticeProps = {
  title?: string;
  children: ReactNode;
  className?: string;
};

/**
 * A quiet, non-blocking notice box for legal context. Rendered as a `note`
 * landmark so screen readers announce it as supplementary information.
 */
export function LegalNotice({ title = "Good to know", children, className = "" }: LegalNoticeProps) {
  return (
    <aside
      role="note"
      className={`flex gap-3 rounded-xl border border-border bg-surface-secondary/60 p-4 text-sm ${className}`}
    >
      <Scale aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
      <div className="space-y-1">
        <p className="font-medium text-foreground">{title}</p>
        <div className="leading-relaxed text-muted">{children}</div>
      </div>
    </aside>
  );
}
