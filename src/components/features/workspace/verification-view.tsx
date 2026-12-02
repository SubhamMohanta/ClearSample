"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Button, Form, toast } from "@heroui/react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { formatDateTime } from "@/components/features/licensing/offer-thread";
import { FormTextField } from "@/components/ui/form-text-field";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { VERIFICATION_STATUS_META, VerificationReviewBadge } from "@/components/ui/status-badge";
import { VerificationBadge } from "@/components/ui/verification-badge";
import { useMyVerification, useSubmitVerification } from "@/hooks/use-verification";
import { getErrorMessage, isApiError } from "@/lib/api-client";
import { type EvidenceForm, evidenceFormSchema, submissionBlocker } from "./verification-schemas";

export function VerificationView() {
  const verification = useMyVerification();

  return (
    <QueryView query={verification} loadingLabel="LOADING VERIFICATION..." errorTitle="Couldn't load your verification">
      {(data) => {
        const blocker = submissionBlocker(data);
        return (
          <div className="grid gap-10 xl:grid-cols-[1fr_1fr]">
            <div className="min-w-0 space-y-8">
              <section aria-labelledby="status-title" className="space-y-3 border-2 border-ink p-5">
                <h2 id="status-title" className="caps text-muted">
                  Current status
                </h2>
                <VerificationBadge status={data.verificationStatus} size="md" withNote />
                <p className="text-sm">{VERIFICATION_STATUS_META[data.verificationStatus].description}</p>
                <p className="text-xs text-muted">
                  Verified rights holders can publish samples and approve licensing requests. An admin
                  reviews every submission by hand.
                </p>
              </section>

              {blocker ? (
                <p role="note" className="border-2 border-dashed border-ink p-4 text-sm">
                  {blocker}
                </p>
              ) : (
                <EvidenceForm />
              )}
            </div>

            <section aria-labelledby="history-title" className="min-w-0 space-y-3">
              <h2 id="history-title" className="caps">
                Submissions
              </h2>
              {data.submissions.length === 0 ? (
                <EmptyPanel title="No submissions yet">
                  <p>Your evidence and the admin&apos;s decision will be listed here.</p>
                </EmptyPanel>
              ) : (
                <ol className="space-y-3">
                  {data.submissions.map((submission) => (
                    <li key={submission.id} className="border-2 border-ink">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-default px-4 py-2">
                        <VerificationReviewBadge status={submission.status} />
                        <time dateTime={submission.submittedAt} className="font-data text-xs text-muted">
                          Sent {formatDateTime(submission.submittedAt)}
                        </time>
                      </div>
                      <div className="space-y-3 p-4">
                        <p className="text-sm whitespace-pre-line">{submission.evidenceDescription}</p>
                        {submission.reviewNotes ? (
                          <div className="border-s-4 border-ink ps-3">
                            <p className="caps text-muted">Admin notes</p>
                            <p className="text-sm whitespace-pre-line">{submission.reviewNotes}</p>
                          </div>
                        ) : null}
                        {submission.reviewedAt ? (
                          <p className="font-data text-xs text-muted">Reviewed {formatDateTime(submission.reviewedAt)}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        );
      }}
    </QueryView>
  );
}

function EvidenceForm() {
  const submit = useSubmitVerification();
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const { control, handleSubmit, setError: setFieldError, reset } = useForm<EvidenceForm>({
    resolver: zodResolver(evidenceFormSchema),
    defaultValues: { evidenceDescription: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await submit.mutateAsync(values);
      reset({ evidenceDescription: "" });
      setAnnouncement("Evidence submitted. An admin will review it.");
      toast.success("Evidence submitted. An admin will review it.");
    } catch (caught) {
      const message = isApiError(caught) ? caught.fieldErrors.evidenceDescription : undefined;
      if (message) setFieldError("evidenceDescription", { message }, { shouldFocus: true });
      else setError(getErrorMessage(caught));
    }
  });

  return (
    <section aria-labelledby="evidence-title" className="space-y-4">
      <h2 id="evidence-title" className="caps">
        Submit ownership evidence
      </h2>
      <Form aria-labelledby="evidence-title" validationBehavior="aria" className="space-y-5" onSubmit={(event) => void onSubmit(event)}>
        <FormTextField
          control={control}
          name="evidenceDescription"
          label="Evidence"
          rows={8}
          placeholder="e.g. We own the master recordings of the releases below. ISRCs: … Distributor account: … Publishing administered by … Contracts available on request."
          description="Describe what proves you control these rights, and include any references in the text: ISRC or ISWC codes, distributor or collecting-society account IDs, catalogue numbers, links. File uploads aren't available yet."
        />
        {error ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
        <p role="status" aria-live="polite" className="text-sm text-muted">
          {announcement}
        </p>
        <Button type="submit" isPending={submit.isPending}>
          Submit for review
        </Button>
      </Form>
    </section>
  );
}
