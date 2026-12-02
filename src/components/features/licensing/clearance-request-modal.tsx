"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Button,
  Description,
  FieldError,
  Form,
  Label,
  Modal,
  NumberField,
  Radio,
  RadioGroup,
  toast,
} from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { LicensingStatusBadge } from "@/components/ui/status-badge";
import { FormTextField } from "@/components/ui/form-text-field";
import { LEGAL_COPY } from "@/components/ui/legal-notice";
import type { SampleDetail } from "@/hooks/use-samples";
import { apiClient, getErrorMessage, isApiError, type Serialized } from "@/lib/api-client";
import { formatPrice, fromMinorUnits } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import type { LicensingRequestView } from "@/modules/licensing/licensing.repository";
import {
  type ClearanceRequestOutput,
  type ClearanceRequestValues,
  clearanceRequestSchema,
  LICENSE_TYPES,
  toRequestBody,
} from "./clearance-request-schema";

type CreatedRequest = Serialized<LicensingRequestView> & { legalNotice: string };

/** Which server field maps to which form field when the API reports a validation error. */
const SERVER_FIELD_MAP = {
  intendedUsage: "intendedUsage",
  projectDescription: "projectDescription",
  requestedLicenseType: "requestedLicenseType",
  proposedPriceMinor: "proposedPrice",
} as const;

/**
 * "Request sample clearance" dialog for producers.
 * Sends POST /api/v1/licensing-requests and, on success, shows the new
 * request's status and expiry instead of the form.
 */
export function ClearanceRequestModal({
  sample,
  isOpen,
  onOpenChange,
}: {
  sample: SampleDetail;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog aria-labelledby="clearance-request-title">
          <Modal.CloseTrigger />
          {/* Mounted only while open, so every opening starts with a fresh form. */}
          {isOpen ? <RequestDialogContent sample={sample} onClose={() => onOpenChange(false)} /> : null}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function RequestDialogContent({ sample, onClose }: { sample: SampleDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<CreatedRequest | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<ClearanceRequestValues, unknown, ClearanceRequestOutput>({
    resolver: zodResolver(clearanceRequestSchema),
    defaultValues: {
      intendedUsage: "",
      projectDescription: "",
      requestedLicenseType: "NON_EXCLUSIVE",
      proposedPrice: fromMinorUnits(sample.priceMinor, sample.currency),
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const request = await apiClient.post<CreatedRequest>(
        "/api/v1/licensing-requests",
        toRequestBody(sample.id, values, sample.currency),
      );
      setCreated(request);
      void queryClient.invalidateQueries({ queryKey: ["licensing-requests"] });
      toast.success(`Clearance request sent for “${sample.title}”.`);
    } catch (error) {
      if (isApiError(error) && error.code === "VALIDATION_ERROR") {
        let matched = false;
        for (const [serverField, formField] of Object.entries(SERVER_FIELD_MAP)) {
          const message = error.fieldErrors[serverField];
          if (message) {
            setError(formField, { message }, { shouldFocus: !matched });
            matched = true;
          }
        }
        if (matched) return;
      }
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        setFormError("Your session has ended or this account can't send requests. Log in as a producer and try again.");
        return;
      }
      if (isApiError(error) && error.status === 404) {
        setFormError("This sample is no longer available for requests.");
        return;
      }
      // 409 (an open request already exists) and anything else: the server's own message.
      setFormError(getErrorMessage(error));
    }
  });

  if (created) {
    return (
      <>
        <Modal.Header>
          <Modal.Heading id="clearance-request-title" className="text-display text-4xl">
            Request sent.
          </Modal.Heading>
        </Modal.Header>
        <Modal.Body className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <LicensingStatusBadge status={created.status} />
            <span className="font-data text-xs text-muted">
              Proposed {formatPrice(created.proposedPriceMinor, created.currency)}
            </span>
          </div>
          <p className="text-sm">
            {sample.rightsHolder.organizationName} can now review your request for{" "}
            <span className="font-semibold">{sample.title}</span>. If nobody acts on it by{" "}
            <span className="font-data">
              {new Date(created.expiresAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
            </span>
            , it expires.
          </p>
          <p className="border-s-4 border-signal-yellow ps-3 text-sm">{LEGAL_COPY.requestIsNotPermission}</p>
          <p className="text-xs text-muted">{created.legalNotice}</p>
          <p className="text-xs text-muted">
            A list of your requests with offers and replies arrives with the licensing workflow
            (Phase 4).
          </p>
        </Modal.Body>
        <Modal.Footer className="flex-wrap gap-3">
          <NextLink href={ROUTES.producer} className={buttonVariants({ variant: "secondary" })}>
            Go to your workspace
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </NextLink>
          <Button onPress={onClose}>Done</Button>
        </Modal.Footer>
      </>
    );
  }

  return (
    <>
      <Modal.Header className="flex-col items-start gap-1">
        <p className="caps text-muted">Request sample clearance</p>
        <Modal.Heading id="clearance-request-title" className="text-display text-4xl">
          {sample.title}
        </Modal.Heading>
        <p className="text-sm text-muted">
          Listed at <span className="font-data text-foreground">{formatPrice(sample.priceMinor, sample.currency)}</span>{" "}
          by {sample.rightsHolder.organizationName}.
        </p>
      </Modal.Header>
      <Form
        aria-labelledby="clearance-request-title"
        validationBehavior="aria"
        className="contents"
        onSubmit={(event) => void onSubmit(event)}
      >
        <Modal.Body className="space-y-5">
          <FormTextField
            control={control}
            name="intendedUsage"
            label="Intended usage"
            rows={3}
            placeholder="e.g. Chopped vocal hook in the chorus of one single"
            description="How and where the sample will be used."
          />
          <FormTextField
            control={control}
            name="projectDescription"
            label="Project description"
            rows={4}
            placeholder="e.g. Debut EP, 5 tracks, independent release on streaming platforms"
            description="The release this is for: format, scale, where it will be published."
          />

          <Controller
            control={control}
            name="requestedLicenseType"
            render={({ field, fieldState }) => (
              <RadioGroup
                name={field.name}
                value={field.value ?? null}
                onChange={field.onChange}
                isInvalid={fieldState.invalid}
                validationBehavior="aria"
                className="gap-3"
              >
                <Label>License type</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {LICENSE_TYPES.map((option) => (
                    <Radio
                      key={option.value}
                      value={option.value}
                      className="border-2 border-ink p-3 transition-shadow has-[input:checked]:shadow-[var(--shadow-hard)]"
                    >
                      <Radio.Content className="caps text-sm">
                        <Radio.Control>
                          <Radio.Indicator />
                        </Radio.Control>
                        {option.label}
                      </Radio.Content>
                      <Description>{option.description}</Description>
                    </Radio>
                  ))}
                </div>
                <FieldError>{fieldState.error?.message}</FieldError>
              </RadioGroup>
            )}
          />

          <Controller
            control={control}
            name="proposedPrice"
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
                formatOptions={{ style: "currency", currency: sample.currency, maximumFractionDigits: 2 }}
              >
                <Label>Proposed price</Label>
                <NumberField.Group>
                  <NumberField.Input ref={field.ref} />
                </NumberField.Group>
                <Description>Starts at the listed price. You can propose a different amount.</Description>
                <FieldError>{fieldState.error?.message}</FieldError>
              </NumberField>
            )}
          />

          <p className="border-s-4 border-signal-yellow ps-3 text-xs">{LEGAL_COPY.requestIsNotPermission}</p>
        </Modal.Body>
        {/* Outside the scrolling body, so the error is visible right next to the button that caused it. */}
        {formError ? (
          <div role="alert" className="pt-3">
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{formError}</Alert.Description>
              </Alert.Content>
            </Alert>
          </div>
        ) : null}
        <Modal.Footer className="gap-3">
          <Button variant="secondary" onPress={onClose} isDisabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isPending={isSubmitting}>
            {isSubmitting ? "Sending…" : "Send request"}
          </Button>
        </Modal.Footer>
      </Form>
    </>
  );
}
