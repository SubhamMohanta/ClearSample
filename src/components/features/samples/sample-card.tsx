import { Skeleton } from "@heroui/react";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { AudioPreviewBar } from "@/components/audio/audio-preview-bar";
import { VerificationBadge } from "@/components/ui/verification-badge";
import type { CatalogueSample } from "@/hooks/use-samples";
import { formatPrice } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { RIGHTS_TYPE_LABELS } from "@/lib/sample-labels";

/** A small monospace tag for musical metadata (BPM, key, mood). */
export function DataTag({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 border border-ink px-1.5 py-0.5 font-data text-[0.6875rem] uppercase">
      <span className="text-muted">{label}</span>
      {value}
    </span>
  );
}

/** One sample in the catalogue grid. */
export function SampleCard({ sample }: { sample: CatalogueSample }) {
  const href = ROUTES.sample(sample.id);

  return (
    <article className="flex h-full flex-col border-2 border-ink bg-surface">
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <p className="caps text-muted">{sample.genre.name}</p>
          <span className="shrink-0 font-data text-[0.6875rem] text-muted uppercase">
            {RIGHTS_TYPE_LABELS[sample.rightsType].short}
          </span>
        </div>

        <h3 className="text-display text-3xl">
          <NextLink
            href={href}
            className="outline-none hover:underline focus-visible:underline focus-visible:decoration-4"
          >
            {sample.title}
          </NextLink>
        </h3>

        <div className="flex flex-wrap gap-1.5">
          {sample.bpm ? <DataTag label="BPM" value={String(sample.bpm)} /> : null}
          {sample.musicalKey ? <DataTag label="Key" value={sample.musicalKey} /> : null}
          {sample.mood ? <DataTag label="Mood" value={sample.mood} /> : null}
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-semibold">{sample.rightsHolder.organizationName}</p>
          <VerificationBadge status={sample.rightsHolder.verificationStatus} withNote />
        </div>

        <div className="mt-auto space-y-3">
          <p className="font-data text-2xl">
            {formatPrice(sample.priceMinor, sample.currency)}
            <span className="ms-2 align-middle text-xs text-muted">listed price</span>
          </p>
          <AudioPreviewBar
            compact
            title={sample.title}
            previewFileReference={sample.previewFileReference}
            durationSeconds={sample.durationSeconds}
          />
        </div>
      </div>

      <NextLink
        href={href}
        aria-label={`View ${sample.title} and request clearance`}
        className="flex items-center justify-between border-t-2 border-ink px-4 py-3 caps outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface"
      >
        View &amp; request
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </NextLink>
    </article>
  );
}

/** Placeholder shown while the catalogue loads. */
export function SampleCardSkeleton() {
  return (
    <div className="flex h-full flex-col gap-4 border-2 border-ink p-4" aria-hidden="true">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-3/4" />
      <div className="flex gap-1.5">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-20" />
      </div>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-6 h-7 w-24" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}
