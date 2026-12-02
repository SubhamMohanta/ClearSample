"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  AlertDialog,
  Button,
  Description,
  FieldError,
  Form,
  Label,
  NumberField,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { FormTextField } from "@/components/ui/form-text-field";
import { LEGAL_COPY } from "@/components/ui/legal-notice";
import {
  type LicensingRequestDetail,
  type Offer,
  type StatusChange,
  useChangeRequestStatus,
  useCreateOffer,
} from "@/hooks/use-licensing";
import { getErrorMessage, isApiError } from "@/lib/api-client";
import { formatPrice, fromMinorUnits } from "@/lib/money";
import { describeTurn, getNegotiationActions, type NegotiationActionId, type Party } from "@/lib/negotiation";
import {
  type OfferFormOutput,
  type OfferFormValues,
  offerFormSchema,
  reasonSchema,
  toOfferBody,
  toReason,
} from "./negotiation-schemas";

type ConfirmKind = Exclude<NegotiationActionId, "makeOffer" | "startReview">;

/**
 * The controls a participant has on a licensing request.
 *
 * Every action is listed, enabled only when the backend's state machine
 * allows it (see lib/negotiation.ts), with one line explaining what it does
 * or why it is unavailable. Producers never see a general "Approve": their
 * only approval is accepting an offer the rights holder wrote.
 *
 * Results are announced in a polite live region and as a toast; failures
 * appear as an alert next to the controls.
 */
export function NegotiationActionPanel({
  request,
  offers,
  party,
}: {
  request: LicensingRequestDetail;
  offers: Offer[];
  party: Party;
}) {
  const changeStatus = useChangeRequestStatus(request.id);
  const createOffer = useCreateOffer(request.id);

  const [isOfferFormOpen, setOfferFormOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  const actions = getNegotiationActions(request.status, party, request.sample.rightsHolder.verificationStatus);
  const openOffer = offers.find((offer) => offer.status === "PENDING") ?? null;
  const isBusy = changeStatus.isPending || createOffer.isPending;

  const runStatusChange = async (change: StatusChange, successMessage: string) => {
    setError(null);
    try {
      await changeStatus.mutateAsync(change);
      setAnnouncement(successMessage);
      toast.success(successMessage);
      setConfirm(null);
    } catch (caught) {
      setError(explain(caught));
      setConfirm(null);
    }
  };

  if (actions.length === 0) {
    return (
      <section aria-labelledby="actions-title" className="space-y-2 border-2 border-ink p-4">
        <h2 id="actions-title" className="caps">
          Actions
        </h2>
        <p className="text-sm text-muted">{describeTurn(request.status, party)}</p>
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="actions-title" className="space-y-4 border-2 border-ink p-4">
      <div className="space-y-1">
        <h2 id="actions-title" className="caps">
          Actions
        </h2>
        <p className="text-sm">{describeTurn(request.status, party)}</p>
      </div>

      <ul className="space-y-3">
        {actions.map((action) => {
          const hintId = `action-hint-${action.id}`;
          const isDanger = action.id === "reject" || action.id === "cancel";
          return (
            <li key={action.id} className="space-y-1">
              <Button
                fullWidth
                variant={action.id === "approve" ? "primary" : isDanger ? "danger-soft" : "secondary"}
                isDisabled={!action.allowed || isBusy}
                aria-describedby={hintId}
                onPress={() => {
                  setError(null);
                  if (action.id === "makeOffer") setOfferFormOpen(true);
                  else if (action.id === "startReview")
                    void runStatusChange({ status: "UNDER_REVIEW" }, "Review started. The producer can see the request is under review.");
                  else setConfirm(action.id);
                }}
              >
                {action.label}
              </Button>
              <p id={hintId} className="text-xs text-muted">
                {action.hint}
              </p>
            </li>
          );
        })}
      </ul>

      {isOfferFormOpen ? (
        <OfferForm
          request={request}
          openOffer={openOffer}
          party={party}
          isSubmitting={createOffer.isPending}
          onCancel={() => setOfferFormOpen(false)}
          onSubmit={async (values) => {
            setError(null);
            try {
              await createOffer.mutateAsync(toOfferBody(values, request.currency));
              const message = party === "RIGHTS_HOLDER" ? "Offer sent to the producer." : "Counteroffer sent to the rights holder.";
              setAnnouncement(message);
              toast.success(message);
              setOfferFormOpen(false);
            } catch (caught) {
              setError(explain(caught));
            }
          }}
        />
      ) : null}

      {error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <ConfirmDialog
        kind={confirm}
        request={request}
        openOffer={openOffer}
        party={party}
        isPending={changeStatus.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={(kind, reason) => {
          const change: StatusChange =
            kind === "approve"
              ? { status: "APPROVED" }
              : { status: kind === "reject" ? "REJECTED" : "CANCELLED", reason };
          const message =
            kind === "approve"
              ? "Approved. The license has been issued."
              : kind === "reject"
                ? "Request rejected. No license was issued."
                : "Request cancelled. No license was issued.";
          void runStatusChange(change, message);
        }}
      />
    </section>
  );
}

/** Turns API errors into a sentence, with clearer wording for the common conflicts. */
function explain(error: unknown): string {
  if (isApiError(error) && error.status === 409) {
    return `${error.message} The page has been refreshed with the latest state.`;
  }
  return getErrorMessage(error);
}

function OfferForm({
  request,
  openOffer,
  party,
  isSubmitting,
  onCancel,
  onSubmit,
}: {
  request: LicensingRequestDetail;
  openOffer: Offer | null;
  party: Party;
  isSubmitting: boolean;
  onCancel: () => void;
  onSubmit: (values: OfferFormOutput) => Promise<void>;
}) {
  const startingAmount = openOffer?.amountMinor ?? request.proposedPriceMinor;
  const { control, handleSubmit } = useForm<OfferFormValues, unknown, OfferFormOutput>({
    resolver: zodResolver(offerFormSchema),
    defaultValues: { amount: fromMinorUnits(startingAmount, request.currency), terms: "" },
  });

  return (
    <Form
      aria-label={party === "RIGHTS_HOLDER" ? "Send an offer" : "Send a counteroffer"}
      validationBehavior="aria"
      className="space-y-4 border-t-2 border-ink pt-4"
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
    >
      <Controller
        control={control}
        name="amount"
        render={({ field, fieldState }) => (
          <NumberField
            fullWidth
            name={field.name}
            value={field.value ?? Number.NaN}
            onChange={(value) => field.onChange(Number.isNaN(value) ? undefined : value)}
            onBlur={field.onBlur}
            isInvalid={fieldState.invalid}
            validationBehavior="aria"
            minValue={0}
            formatOptions={{ style: "currency", currency: request.currency, maximumFractionDigits: 2 }}
          >
            <Label>Price</Label>
            <NumberField.Group>
              <NumberField.Input ref={field.ref} />
            </NumberField.Group>
            <Description>
              {openOffer ? `The open offer is ${formatPrice(openOffer.amountMinor, request.currency)}.` : null}
            </Description>
            <FieldError>{fieldState.error?.message}</FieldError>
          </NumberField>
        )}
      />
      <FormTextField
        control={control}
        name="terms"
        label="Terms"
        rows={4}
        placeholder="e.g. Use in one released track, credit as listed, worldwide streaming."
        description="What the license covers: usage, credit, territory, duration."
      />
      <p className="border-s-4 border-signal-yellow ps-3 text-xs">{LEGAL_COPY.requestIsNotPermission}</p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isPending={isSubmitting}>
          {party === "RIGHTS_HOLDER" ? "Send offer" : "Send counteroffer"}
        </Button>
        <Button variant="secondary" onPress={onCancel} isDisabled={isSubmitting}>
          Cancel
        </Button>
      </div>
    </Form>
  );
}

function ConfirmDialog({
  kind,
  request,
  openOffer,
  party,
  isPending,
  onClose,
  onConfirm,
}: {
  kind: ConfirmKind | null;
  request: LicensingRequestDetail;
  openOffer: Offer | null;
  party: Party;
  isPending: boolean;
  onClose: () => void;
  onConfirm: (kind: ConfirmKind, reason: string | undefined) => void;
}) {
  const [reason, setReason] = useState("");
  const reasonCheck = reasonSchema.safeParse(reason);
  const reasonError = reasonCheck.success ? null : reasonCheck.error.issues[0]?.message;

  const amount =
    kind === "approve" && openOffer && request.status !== "UNDER_REVIEW"
      ? formatPrice(openOffer.amountMinor, request.currency)
      : formatPrice(request.proposedPriceMinor, request.currency);

  const copy =
    kind === "approve"
      ? {
          heading: party === "PRODUCER" ? "Accept this offer?" : "Approve this request?",
          body:
            party === "PRODUCER"
              ? `You agree to ${amount} and the rights holder's terms for "${request.sample.title}". A license record is issued immediately and can't be undone here.`
              : `You license "${request.sample.title}" to ${request.producer.displayName} for ${amount}. A license record is issued immediately and can't be undone here.`,
          confirm: party === "PRODUCER" ? "Accept offer" : "Approve",
          status: "accent" as const,
        }
      : kind === "reject"
        ? {
            heading: "Reject this request?",
            body: "The request closes and no license is issued. The producer would need to send a new request.",
            confirm: "Reject request",
            status: "danger" as const,
          }
        : {
            heading: "Cancel this request?",
            body: "The request closes and no license is issued. You can send a new request later.",
            confirm: "Cancel request",
            status: "danger" as const,
          };

  return (
    <AlertDialog.Backdrop
      isOpen={kind !== null}
      onOpenChange={(open) => {
        if (!open) {
          setReason("");
          onClose();
        }
      }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-[440px]">
          <AlertDialog.Header>
            <AlertDialog.Icon status={copy.status} />
            <AlertDialog.Heading>{copy.heading}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="space-y-4">
            <p className="text-sm">{copy.body}</p>
            {kind === "reject" || kind === "cancel" ? (
              <TextField
                fullWidth
                name="reason"
                value={reason}
                onChange={setReason}
                isInvalid={Boolean(reasonError)}
                validationBehavior="aria"
              >
                <Label>Reason (optional)</Label>
                <TextArea rows={3} />
                <Description>Kept in the audit log with the decision.</Description>
                <FieldError>{reasonError}</FieldError>
              </TextField>
            ) : null}
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button slot="close" variant="secondary" isDisabled={isPending}>
              Keep it open
            </Button>
            <Button
              variant={copy.status === "danger" ? "danger" : "primary"}
              isPending={isPending}
              isDisabled={Boolean(reasonError)}
              onPress={() => {
                if (kind) onConfirm(kind, toReason(reason));
                setReason("");
              }}
            >
              {copy.confirm}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
