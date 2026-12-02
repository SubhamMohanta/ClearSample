"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Button,
  Description,
  FieldError,
  Form,
  Label,
  ListBox,
  Modal,
  NumberField,
  Radio,
  RadioGroup,
  Select,
  toast,
} from "@heroui/react";
import { FileAudio } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { FormTextField } from "@/components/ui/form-text-field";
import type { VerificationStatus } from "@/generated/prisma/enums";
import { type CatalogueSample, useCreateSample, useGenres, useUpdateSample } from "@/hooks/use-samples";
import { getErrorMessage, isApiError } from "@/lib/api-client";
import { fromMinorUnits } from "@/lib/money";
import { MUSICAL_KEYS } from "@/lib/musical-keys";
import { RIGHTS_TYPE_LABELS } from "@/lib/sample-labels";
import {
  RIGHTS_TYPES,
  SAMPLE_SERVER_FIELDS,
  type SampleFormOutput,
  type SampleFormValues,
  sampleFormSchema,
  toCreateSampleBody,
  toUpdateSampleBody,
} from "./sample-form-schema";

const NONE = "__none__";

/**
 * Create or edit one of the rights holder's samples.
 * `sample` null means "new sample". Rendered only while open, so every
 * opening starts from fresh values.
 */
export function SampleFormModal({
  sample,
  isOpen,
  onOpenChange,
  verificationStatus,
}: {
  sample: CatalogueSample | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  verificationStatus: VerificationStatus | undefined;
}) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog aria-labelledby="sample-form-title">
          <Modal.CloseTrigger />
          {isOpen ? (
            <SampleFormContent sample={sample} verificationStatus={verificationStatus} onClose={() => onOpenChange(false)} />
          ) : null}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function SampleFormContent({
  sample,
  verificationStatus,
  onClose,
}: {
  sample: CatalogueSample | null;
  verificationStatus: VerificationStatus | undefined;
  onClose: () => void;
}) {
  const genres = useGenres();
  const createSample = useCreateSample();
  const updateSample = useUpdateSample();
  const [formError, setFormError] = useState<string | null>(null);

  const isEdit = sample !== null;
  const currency = sample?.currency ?? "INR";
  const isVerified = verificationStatus === "VERIFIED";

  const { control, handleSubmit, setError } = useForm<SampleFormValues, unknown, SampleFormOutput>({
    resolver: zodResolver(sampleFormSchema),
    defaultValues: {
      title: sample?.title ?? "",
      description: sample?.description ?? "",
      genreId: sample?.genre.id ?? "",
      bpm: sample?.bpm ?? undefined,
      musicalKey: sample?.musicalKey ?? "",
      mood: sample?.mood ?? "",
      rightsType: sample?.rightsType ?? "MASTER",
      price: sample ? fromMinorUnits(sample.priceMinor, currency) : undefined,
      licensingConditions: sample?.licensingConditions ?? "",
      status: sample?.status ?? "DRAFT",
    },
  });

  // Keep an existing key selectable even if it is spelled differently from the list.
  const keyOptions =
    sample?.musicalKey && !MUSICAL_KEYS.includes(sample.musicalKey) ? [sample.musicalKey, ...MUSICAL_KEYS] : MUSICAL_KEYS;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      if (isEdit) {
        await updateSample.mutateAsync({ id: sample.id, input: toUpdateSampleBody(values, currency) });
        toast.success(`Saved "${values.title}".`);
      } else {
        await createSample.mutateAsync(toCreateSampleBody(values, currency));
        toast.success(values.status === "PUBLISHED" ? `Published "${values.title}".` : `Saved "${values.title}" as a draft.`);
      }
      onClose();
    } catch (error) {
      if (isApiError(error) && error.code === "VALIDATION_ERROR") {
        let matched = false;
        for (const [apiField, formField] of Object.entries(SAMPLE_SERVER_FIELDS)) {
          const message = error.fieldErrors[apiField];
          if (message) {
            setError(formField, { message }, { shouldFocus: !matched });
            matched = true;
          }
        }
        if (matched) return;
      }
      setFormError(getErrorMessage(error));
    }
  });

  const isSubmitting = createSample.isPending || updateSample.isPending;

  return (
    <Form
      aria-labelledby="sample-form-title"
      validationBehavior="aria"
      className="contents"
      onSubmit={(event) => void onSubmit(event)}
    >
      <Modal.Header>
        <Modal.Heading id="sample-form-title" className="text-display text-4xl">
          {isEdit ? "Edit sample" : "New sample"}
        </Modal.Heading>
      </Modal.Header>
      <Modal.Body className="space-y-5">
        <FormTextField control={control} name="title" label="Title" />
        <FormTextField control={control} name="description" label="Description" rows={3} />

        <div className="grid gap-5 sm:grid-cols-2">
          <Controller
            control={control}
            name="genreId"
            render={({ field, fieldState }) => (
              <Select
                fullWidth
                value={field.value || null}
                onChange={(key) => field.onChange(key ? String(key) : "")}
                isInvalid={fieldState.invalid}
                isDisabled={!genres.data}
                placeholder="Choose a genre"
              >
                <Label>Genre</Label>
                <Select.Trigger ref={field.ref}>
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                {genres.isError ? <Description>Genres couldn&apos;t be loaded.</Description> : null}
                <FieldError>{fieldState.error?.message}</FieldError>
                <Select.Popover>
                  <ListBox>
                    {(genres.data ?? []).map((genre) => (
                      <ListBox.Item key={genre.id} id={genre.id} textValue={genre.name}>
                        {genre.name}
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            )}
          />

          <Controller
            control={control}
            name="musicalKey"
            render={({ field }) => (
              <Select fullWidth value={field.value || NONE} onChange={(key) => field.onChange(key === NONE || !key ? "" : String(key))}>
                <Label>Musical key</Label>
                <Select.Trigger ref={field.ref}>
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    <ListBox.Item id={NONE} textValue="Not set">
                      Not set
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                    {keyOptions.map((musicalKey) => (
                      <ListBox.Item key={musicalKey} id={musicalKey} textValue={musicalKey}>
                        {musicalKey}
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            )}
          />

          <Controller
            control={control}
            name="bpm"
            render={({ field, fieldState }) => (
              <NumberField
                fullWidth
                value={field.value ?? Number.NaN}
                onChange={(value) => field.onChange(Number.isNaN(value) ? undefined : value)}
                onBlur={field.onBlur}
                isInvalid={fieldState.invalid}
                validationBehavior="aria"
                minValue={0}
              >
                <Label>BPM</Label>
                <NumberField.Group>
                  <NumberField.Input ref={field.ref} placeholder="Optional" />
                </NumberField.Group>
                <FieldError>{fieldState.error?.message}</FieldError>
              </NumberField>
            )}
          />

          <FormTextField control={control} name="mood" label="Mood" placeholder="Optional, e.g. mellow" />
        </div>

        <Controller
          control={control}
          name="rightsType"
          render={({ field, fieldState }) => (
            <RadioGroup name={field.name} value={field.value} onChange={field.onChange} isInvalid={fieldState.invalid} validationBehavior="aria">
              <Label>Rights this listing covers</Label>
              <div className="grid gap-2">
                {RIGHTS_TYPES.map((value) => (
                  <Radio key={value} value={value} className="border-2 border-ink p-3 has-[input:checked]:shadow-[var(--shadow-hard)]">
                    <Radio.Content className="caps text-sm">
                      <Radio.Control>
                        <Radio.Indicator />
                      </Radio.Control>
                      {RIGHTS_TYPE_LABELS[value].short}
                    </Radio.Content>
                    <Description>{RIGHTS_TYPE_LABELS[value].long}</Description>
                  </Radio>
                ))}
              </div>
              <FieldError>{fieldState.error?.message}</FieldError>
            </RadioGroup>
          )}
        />

        <Controller
          control={control}
          name="price"
          render={({ field, fieldState }) => (
            <NumberField
              fullWidth
              value={field.value ?? Number.NaN}
              onChange={(value) => field.onChange(Number.isNaN(value) ? undefined : value)}
              onBlur={field.onBlur}
              isInvalid={fieldState.invalid}
              validationBehavior="aria"
              minValue={0}
              formatOptions={{ style: "currency", currency, maximumFractionDigits: 2 }}
            >
              <Label>Listed price</Label>
              <NumberField.Group>
                <NumberField.Input ref={field.ref} />
              </NumberField.Group>
              <Description>Producers can propose a different amount.</Description>
              <FieldError>{fieldState.error?.message}</FieldError>
            </NumberField>
          )}
        />

        <FormTextField
          control={control}
          name="licensingConditions"
          label="Licensing conditions"
          rows={4}
          description="What a license allows by default: usage, credit, territory."
        />

        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <RadioGroup name={field.name} value={field.value} onChange={field.onChange} validationBehavior="aria">
              <Label>Visibility</Label>
              <div className="grid gap-2">
                <StatusOption value="DRAFT" label="Draft" description="Only you can see it." />
                <StatusOption
                  value="PUBLISHED"
                  label="Published"
                  isDisabled={!isVerified && field.value !== "PUBLISHED"}
                  description={
                    isVerified
                      ? "Listed in the public catalogue; producers can request it."
                      : "Publishing unlocks once an admin has verified your ownership evidence."
                  }
                />
                {isEdit ? <StatusOption value="ARCHIVED" label="Archived" description="Hidden from the catalogue; kept on record." /> : null}
              </div>
            </RadioGroup>
          )}
        />

        <div role="note" className="space-y-1 border-2 border-dashed border-ink p-3">
          <p className="flex items-center gap-2 caps">
            <FileAudio aria-hidden="true" className="size-4" />
            Audio files
          </p>
          <p className="text-xs text-muted">
            Uploading audio isn&apos;t available yet. The API doesn&apos;t accept file references from this form, so
            the preview and full-quality file stay empty until file storage is built.
          </p>
          {sample?.previewFileReference ? (
            <p className="font-data text-xs">Preview reference: {sample.previewFileReference}</p>
          ) : null}
        </div>
      </Modal.Body>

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
          {isEdit ? "Save changes" : "Create sample"}
        </Button>
      </Modal.Footer>
    </Form>
  );
}

function StatusOption({
  value,
  label,
  description,
  isDisabled,
}: {
  value: string;
  label: string;
  description: string;
  isDisabled?: boolean;
}) {
  return (
    <Radio value={value} isDisabled={isDisabled} className="border-2 border-ink p-3 has-[input:checked]:shadow-[var(--shadow-hard)]">
      <Radio.Content className="caps text-sm">
        <Radio.Control>
          <Radio.Indicator />
        </Radio.Control>
        {label}
      </Radio.Content>
      <Description>{description}</Description>
    </Radio>
  );
}
