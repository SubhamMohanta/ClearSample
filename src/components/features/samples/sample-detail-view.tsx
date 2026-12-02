"use client";

import { Button, Chip, Skeleton } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { ArrowLeft, RotateCcw, Scale } from "lucide-react";
import NextLink from "next/link";
import type { ReactNode } from "react";
import { AudioPreviewBar } from "@/components/audio/audio-preview-bar";
import { RequestClearanceCta } from "@/components/features/licensing/request-clearance-cta";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { LEGAL_COPY } from "@/components/ui/legal-notice";
import { VERIFICATION_STATUS_META } from "@/components/ui/status-badge";
import { VerificationBadge } from "@/components/ui/verification-badge";
import { useSample } from "@/hooks/use-samples";
import { getErrorMessage, isApiError } from "@/lib/api-client";
import { formatDuration } from "@/lib/audio";
import { formatPrice } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { RIGHTS_TYPE_LABELS } from "@/lib/sample-labels";

function MetaCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1 border-e-2 border-b-2 border-ink p-3">
      <dt className="caps text-muted">{label}</dt>
      <dd className="font-data text-sm">{children}</dd>
    </div>
  );
}

/** Everything about one sample, plus the action to request clearance. */
export function SampleDetailView({ id }: { id: string }) {
  const sample = useSample(id);

  if (sample.isPending) return <DetailSkeleton />;

  if (sample.isError) {
    const isMissing = isApiError(sample.error) && sample.error.status === 404;
    return (
      <div className="p-5 sm:p-8 lg:p-10">
        <div role="alert" className="max-w-xl space-y-4 border-2 border-ink p-6">
          <p className="caps">{isMissing ? "Sample not found" : "Couldn't load this sample"}</p>
          <p className="text-sm text-muted">
            {isMissing
              ? "It may have been removed or unpublished, or the link is wrong."
              : getErrorMessage(sample.error)}
          </p>
          <div className="flex flex-wrap gap-3">
            {isMissing ? null : (
              <Button onPress={() => void sample.refetch()}>
                <RotateCcw aria-hidden="true" className="size-4" />
                Try again
              </Button>
            )}
            <NextLink href={ROUTES.samples} className={buttonVariants({ variant: "secondary" })}>
              Back to catalogue
            </NextLink>
          </div>
        </div>
      </div>
    );
  }

  const data = sample.data;
  const rights = RIGHTS_TYPE_LABELS[data.rightsType];

  return (
    <article className="grid lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-8 border-b-2 border-ink p-5 sm:p-8 lg:border-e-2 lg:border-b-0 lg:p-10">
        <NextLink
          href={ROUTES.samples}
          className="inline-flex items-center gap-2 caps underline-offset-4 hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Catalogue
        </NextLink>

        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="caps text-muted">{data.genre.name}</p>
            {data.status !== "PUBLISHED" ? (
              <Chip color="warning" variant="soft" size="sm">
                <Chip.Label>{data.status === "DRAFT" ? "Draft · not public" : "Archived · not public"}</Chip.Label>
              </Chip>
            ) : null}
          </div>
          <h1 className="text-display text-[clamp(3rem,7vw,5.5rem)]">{data.title}</h1>
          <p className="max-w-2xl text-base leading-relaxed whitespace-pre-line text-muted">
            {data.description}
          </p>
        </header>

        <dl className="grid grid-cols-2 border-s-2 border-t-2 border-ink sm:grid-cols-3">
          <MetaCell label="BPM">{data.bpm ?? "—"}</MetaCell>
          <MetaCell label="Key">{data.musicalKey ?? "—"}</MetaCell>
          <MetaCell label="Mood">{data.mood ?? "—"}</MetaCell>
          <MetaCell label="Length">{data.durationSeconds ? formatDuration(data.durationSeconds) : "—"}</MetaCell>
          <MetaCell label="Rights covered">{rights.short}</MetaCell>
          <MetaCell label="Listed">
            {new Date(data.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
          </MetaCell>
        </dl>

        <section aria-labelledby="preview-title" className="space-y-3">
          <h2 id="preview-title" className="caps">
            Preview
          </h2>
          <AudioPreviewBar
            title={data.title}
            previewFileReference={data.previewFileReference}
            audioFileReference={data.audioFileReference}
            durationSeconds={data.durationSeconds}
          />
        </section>

        <section aria-labelledby="conditions-title" className="space-y-3">
          <h2 id="conditions-title" className="caps">
            Licensing conditions
          </h2>
          <p className="text-sm text-muted">{rights.long}</p>
          <p className="border-2 border-ink p-4 text-sm leading-relaxed whitespace-pre-line">
            {data.licensingConditions}
          </p>
        </section>
      </div>

      <aside aria-label="Price and rights holder" className="space-y-0">
        <div className="space-y-4 border-b-2 border-ink p-5 sm:p-8">
          <p className="caps text-muted">Listed price</p>
          <p className="font-data text-4xl">{formatPrice(data.priceMinor, data.currency)}</p>
          <p className="text-xs text-muted">The rights holder&apos;s asking price. You can propose a different amount.</p>
          <RequestClearanceCta sample={data} />
        </div>

        <div className="space-y-3 border-b-2 border-ink p-5 sm:p-8">
          <p className="caps text-muted">Rights holder</p>
          <p className="text-lg font-semibold">{data.rightsHolder.organizationName}</p>
          <VerificationBadge status={data.rightsHolder.verificationStatus} size="md" withNote />
          <p className="text-xs text-muted">
            {VERIFICATION_STATUS_META[data.rightsHolder.verificationStatus].description}
          </p>
        </div>

        <section aria-labelledby="legal-title" className="space-y-3 p-5 sm:p-8">
          <h2 id="legal-title" className="flex items-center gap-2 caps">
            <Scale aria-hidden="true" className="size-4" />
            Before you request
          </h2>
          <ul className="space-y-3 text-sm leading-relaxed">
            <li className="border-s-4 border-ink ps-3">{LEGAL_COPY.audioIdentification}</li>
            <li className="border-s-4 border-ink ps-3">{LEGAL_COPY.splitRights}</li>
            <li className="border-s-4 border-signal-yellow ps-3">{LEGAL_COPY.requestIsNotPermission}</li>
          </ul>
          <p className="text-xs text-muted">{LEGAL_COPY.notLegalAdvice}</p>
        </section>
      </aside>
    </article>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-6 p-5 sm:p-8 lg:border-e-2 lg:border-ink lg:p-10">
        <BrutalistLoader variant="inline" size="sm" label="LOADING SAMPLE..." />
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
      <div className="space-y-4 p-5 sm:p-8">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-11 w-full" />
      </div>
    </div>
  );
}
