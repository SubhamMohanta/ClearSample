"use client";

import { Disclosure } from "@heroui/react";
import { ArrowUpRight, AudioLines, BookOpen, FileText } from "lucide-react";
import NextLink from "next/link";
import { ROUTES } from "@/lib/routes";
import type { StreamCitation } from "@/modules/ai/stream-events";

/**
 * The sources below an answer, best first.
 *   SAMPLE             links to the sample's page.
 *   LICENSING_REQUEST  links to the request in the user's workspace.
 *   GUIDE              shows the guide title; the passage expands in place.
 */

const CARD = "border-2 border-ink bg-surface";
const TAG = "font-data text-[0.6875rem] font-bold uppercase tracking-wider text-muted";

function Similarity({ value }: { value?: number }) {
  if (value === undefined) return null;
  return (
    <span className={TAG} title="How closely this source matched your question (cosine similarity)">
      {/* Spoken as "match 0.82" rather than a bare number. */}
      <span className="sr-only">Match </span>
      {value.toFixed(2)}
    </span>
  );
}

function LinkCard({
  href,
  icon,
  kind,
  citation,
  onNavigate,
}: {
  href: string;
  icon: React.ReactNode;
  kind: string;
  citation: StreamCitation;
  onNavigate: () => void;
}) {
  return (
    <NextLink
      href={href}
      onClick={onNavigate}
      className={`${CARD} group flex items-start gap-3 px-3 py-2.5 outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface motion-reduce:transition-none`}
    >
      <span aria-hidden="true" className="mt-0.5 shrink-0">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`${TAG} block group-hover:text-surface group-focus-visible:text-surface`}>{kind}</span>
        <span className="block truncate text-sm font-semibold">{citation.title}</span>
      </span>
      <Similarity value={citation.similarity} />
      <ArrowUpRight aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
    </NextLink>
  );
}

export function CitationCards({
  citations,
  onNavigate,
}: {
  citations: StreamCitation[];
  /** Called when a link is followed (the drawer closes on phones). */
  onNavigate: () => void;
}) {
  if (citations.length === 0) return null;
  return (
    <section aria-label="Sources" className="space-y-2">
      <h3 className="caps text-muted">Sources</h3>
      <ul className="space-y-2">
        {citations.map((citation) => (
          <li key={`${citation.sourceType}:${citation.sourceId}`}>
            {citation.sourceType === "SAMPLE" ? (
              <LinkCard
                href={ROUTES.sample(citation.sourceId)}
                icon={<AudioLines className="size-4" />}
                kind="Sample"
                citation={citation}
                onNavigate={onNavigate}
              />
            ) : citation.sourceType === "LICENSING_REQUEST" && citation.url ? (
              <LinkCard
                href={citation.url}
                icon={<FileText className="size-4" />}
                kind="Your request"
                citation={citation}
                onNavigate={onNavigate}
              />
            ) : (
              <Disclosure className={CARD}>
                <Disclosure.Heading>
                  <Disclosure.Trigger className="flex w-full items-start gap-3 px-3 py-2.5 text-start outline-none focus-visible:bg-default">
                    <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className={`${TAG} block`}>
                        {citation.sourceType === "GUIDE" ? "Licensing guide" : "Request"}
                      </span>
                      <span className="block text-sm font-semibold">{citation.title}</span>
                    </span>
                    <Similarity value={citation.similarity} />
                    <Disclosure.Indicator />
                  </Disclosure.Trigger>
                </Disclosure.Heading>
                <Disclosure.Content>
                  <Disclosure.Body className="border-t-2 border-dashed border-ink px-3 py-2.5 text-sm leading-relaxed text-muted">
                    {citation.snippet ?? "This source has no preview."}
                  </Disclosure.Body>
                </Disclosure.Content>
              </Disclosure>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
