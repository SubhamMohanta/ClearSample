"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, AlertDialog, Button, Form, toast } from "@heroui/react";
import { ExternalLink } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { formatDateTime } from "@/components/features/licensing/offer-thread";
import { CataloguePagination } from "@/components/features/samples/catalogue-pagination";
import { DetailCell, FilterLinks } from "@/components/features/workspace/workspace-ui";
import { FormTextField } from "@/components/ui/form-text-field";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { VerificationReviewBadge } from "@/components/ui/status-badge";
import { VerificationBadge } from "@/components/ui/verification-badge";
import { type AdminVerification, useAdminVerifications, useReviewVerification } from "@/hooks/use-admin";
import { getErrorMessage, isApiError } from "@/lib/api-client";
import {
  buildFilterHref,
  parsePage,
  parseQueueTab,
  QUEUE_TAB_LABELS,
  QUEUE_TABS,
  queueTabToStatus,
  type ReviewNotesForm,
  reviewNotesSchema,
  safeExternalUrl,
} from "./admin-schemas";

type PendingDecision = { item: AdminVerification; decision: "APPROVED" | "REJECTED" };

/**
 * The verification review queue: status tabs, one card per submission
 * (oldest first), and Approve/Reject on pending ones. Tab and page live in
 * the URL (?status=&page=). Outcomes are announced in a role="status" region.
 */
export function VerificationQueue() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseQueueTab(searchParams.get("status"));
  const page = parsePage(searchParams.get("page"));

  const queue = useAdminVerifications({ status: queueTabToStatus(tab), page, pageSize: 10 });
  const review = useReviewVerification();

  const [pending, setPending] = useState<PendingDecision | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  const hrefFor = (nextTab: string, nextPage = 1) =>
    buildFilterHref(pathname, { status: nextTab === "PENDING" ? undefined : nextTab, page: nextPage });

  const submitDecision = async ({ reviewNotes }: ReviewNotesForm) => {
    if (!pending) return;
    const { item, decision } = pending;
    setError(null);
    try {
      await review.mutateAsync({ id: item.id, decision, reviewNotes });
      const message =
        decision === "APPROVED"
          ? `${item.rightsHolder.organizationName} is now verified.`
          : `Verification for ${item.rightsHolder.organizationName} was rejected. They can submit new evidence.`;
      setAnnouncement(message);
      toast.success(message);
    } catch (caught) {
      setAnnouncement("");
      setError(
        isApiError(caught) && caught.status === 409
          ? `${caught.message} The queue has been refreshed.`
          : getErrorMessage(caught),
      );
    } finally {
      setPending(null);
    }
  };

  return (
    <>
      <FilterLinks
        label="Filter submissions by status"
        active={tab}
        hrefFor={(value) => hrefFor(value)}
        options={QUEUE_TABS.map((value) => ({ value, label: QUEUE_TAB_LABELS[value] }))}
      />

      {/* Always rendered, so screen readers pick up the message when it appears. */}
      <div role="status" aria-live="polite" className="empty:hidden mb-6">
        {announcement ? <p className="border-2 border-ink bg-default px-4 py-3 text-sm">{announcement}</p> : null}
      </div>

      {error ? (
        <div className="mb-6">
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      ) : null}

      <QueryView
        query={queue}
        loadingLabel="LOADING SUBMISSIONS..."
        errorTitle="Couldn't load the verification queue"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyPanel title={tab === "PENDING" ? "Nothing waiting for review" : `No ${QUEUE_TAB_LABELS[tab].toLowerCase()} submissions`}>
            <p>Rights holders&apos; ownership evidence appears here when they submit it.</p>
          </EmptyPanel>
        }
      >
        {(data) => (
          <div className="space-y-6">
            <ol className="space-y-5" aria-label={`${QUEUE_TAB_LABELS[tab]} submissions`}>
              {data.items.map((item) => (
                <li key={item.id}>
                  <SubmissionCard
                    item={item}
                    isBusy={review.isPending}
                    onDecide={(decision) => {
                      setError(null);
                      setPending({ item, decision });
                    }}
                  />
                </li>
              ))}
            </ol>
            <CataloguePagination meta={data.meta} onPageChange={(next) => router.push(hrefFor(tab, next))} />
          </div>
        )}
      </QueryView>

      <ReviewDialog
        pending={pending}
        isSubmitting={review.isPending}
        onClose={() => setPending(null)}
        onSubmit={submitDecision}
      />
    </>
  );
}

/** One submission, with everything an admin needs to decide on it. */
export function SubmissionCard({
  item,
  isBusy,
  onDecide,
}: {
  item: AdminVerification;
  isBusy: boolean;
  onDecide?: (decision: "APPROVED" | "REJECTED") => void;
}) {
  const titleId = `submission-${item.id}`;
  const isPending = item.status === "PENDING";

  return (
    <article aria-labelledby={titleId} className="border-2 border-ink">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-default px-4 py-3">
        <h2 id={titleId} className="text-lg font-semibold">
          {item.rightsHolder.organizationName}
        </h2>
        <VerificationReviewBadge status={item.status} />
      </header>

      <div className="space-y-4 p-4">
        <dl className="grid border-s-2 border-t-2 border-ink sm:grid-cols-2 xl:grid-cols-4">
          <DetailCell label="Account">
            <span className="block">{item.rightsHolder.user.name}</span>
            <span className="block font-data text-xs break-all text-muted">{item.rightsHolder.user.email}</span>
          </DetailCell>
          <DetailCell label="Submitted">
            <time dateTime={item.submittedAt} className="font-data text-xs">
              {formatDateTime(item.submittedAt)}
            </time>
          </DetailCell>
          <DetailCell label="Current badge">
            <VerificationBadge status={item.rightsHolder.verificationStatus} />
          </DetailCell>
          <DetailCell label="Evidence reference">
            <EvidenceReference reference={item.evidenceFileReference} />
          </DetailCell>
        </dl>

        <div className="space-y-1">
          <h3 className="caps text-muted">Ownership evidence</h3>
          <p className="text-sm whitespace-pre-line break-words">{item.evidenceDescription}</p>
        </div>

        {item.reviewNotes || item.reviewedAt ? (
          <div className="space-y-1 border-s-4 border-ink ps-3">
            <h3 className="caps text-muted">Review notes</h3>
            {item.reviewNotes ? <p className="text-sm whitespace-pre-line break-words">{item.reviewNotes}</p> : null}
            <p className="font-data text-xs text-muted">
              {item.reviewedBy ? `By ${item.reviewedBy.name}` : "Reviewer unknown"}
              {item.reviewedAt ? ` · ${formatDateTime(item.reviewedAt)}` : ""}
            </p>
          </div>
        ) : null}

        {isPending && onDecide ? (
          <div className="flex flex-wrap gap-3 border-t-2 border-ink pt-4">
            <Button isDisabled={isBusy} onPress={() => onDecide("APPROVED")}>
              Approve
            </Button>
            <Button variant="danger-soft" isDisabled={isBusy} onPress={() => onDecide("REJECTED")}>
              Reject
            </Button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

/** A clickable link only for http(s) URLs; anything else is shown as inert text. */
function EvidenceReference({ reference }: { reference: string | null }) {
  if (!reference) {
    return <span className="text-xs text-muted">None. Evidence is a written description only.</span>;
  }
  const href = safeExternalUrl(reference);
  if (!href) {
    return (
      <span className="block space-y-1">
        <span className="block font-data text-xs break-all">{reference}</span>
        <span className="block text-xs text-muted">Not a web link, so it isn&apos;t clickable.</span>
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="inline-flex items-start gap-1 font-data text-xs break-all underline underline-offset-4"
    >
      {reference}
      <ExternalLink aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function ReviewDialog({
  pending,
  isSubmitting,
  onClose,
  onSubmit,
}: {
  pending: PendingDecision | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (values: ReviewNotesForm) => Promise<void>;
}) {
  return (
    <AlertDialog.Backdrop
      isOpen={pending !== null}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-[480px]">
          {/* Mounted only while open, so every decision starts with an empty notes field. */}
          {pending ? <ReviewForm pending={pending} isSubmitting={isSubmitting} onSubmit={onSubmit} /> : null}
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}

function ReviewForm({
  pending,
  isSubmitting,
  onSubmit,
}: {
  pending: PendingDecision;
  isSubmitting: boolean;
  onSubmit: (values: ReviewNotesForm) => Promise<void>;
}) {
  const isApprove = pending.decision === "APPROVED";
  const organization = pending.item.rightsHolder.organizationName;
  const { control, handleSubmit } = useForm<ReviewNotesForm>({
    resolver: zodResolver(reviewNotesSchema),
    defaultValues: { reviewNotes: "" },
  });

  return (
    <>
      <AlertDialog.Header>
        <AlertDialog.Icon status={isApprove ? "accent" : "danger"} />
        <AlertDialog.Heading id="review-dialog-title">
          {isApprove ? `Verify ${organization}?` : `Reject ${organization}'s evidence?`}
        </AlertDialog.Heading>
      </AlertDialog.Header>
      <Form
        aria-labelledby="review-dialog-title"
        validationBehavior="aria"
        className="contents"
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      >
        <AlertDialog.Body className="space-y-4">
          <p className="text-sm">
            {isApprove
              ? "They get the Verified badge, and can publish samples and approve licensing requests. This confirms you reviewed their evidence; it is not legal advice about who owns the rights."
              : "Their badge shows Verification rejected, and they can't publish or approve requests until new evidence is approved."}
          </p>
          <FormTextField
            control={control}
            name="reviewNotes"
            label="Review notes (required)"
            rows={4}
            description="Shown to the rights holder and kept with the decision."
          />
        </AlertDialog.Body>
        <AlertDialog.Footer>
          <Button slot="close" variant="secondary" isDisabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant={isApprove ? "primary" : "danger"} isPending={isSubmitting}>
            {isApprove ? "Approve and verify" : "Reject evidence"}
          </Button>
        </AlertDialog.Footer>
      </Form>
    </>
  );
}
