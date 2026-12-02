"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Button,
  Checkbox,
  CheckboxGroup,
  Description,
  FieldError,
  Form,
  Label,
  toast,
} from "@heroui/react";
import { useState } from "react";
import { Controller, type FieldValues, type Path, type UseFormSetError, useForm } from "react-hook-form";
import { FormTextField } from "@/components/ui/form-text-field";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { VerificationBadge } from "@/components/ui/verification-badge";
import { type MyProfile, type ProducerProfile, type RightsHolderProfile, useMyProfile, useUpdateProfile } from "@/hooks/use-profile";
import { useGenres } from "@/hooks/use-samples";
import { getErrorMessage, isApiError } from "@/lib/api-client";
import {
  type ProducerProfileForm,
  producerProfileFormSchema,
  type RightsHolderProfileForm,
  rightsHolderProfileFormSchema,
  toProducerProfileBody,
  toRightsHolderProfileBody,
} from "./profile-schemas";

/** Puts the server's per-field messages on the matching inputs. Returns true when any matched. */
function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: Path<T>[]): boolean {
  if (!isApiError(error) || error.code !== "VALIDATION_ERROR") return false;
  let matched = false;
  for (const field of fields) {
    const message = error.fieldErrors[field];
    if (message) {
      setError(field, { message }, { shouldFocus: !matched });
      matched = true;
    }
  }
  return matched;
}

function SaveFeedback({ error, saved }: { error: string | null; saved: string }) {
  return (
    <>
      {error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
      <p role="status" aria-live="polite" className="text-sm text-muted">
        {saved}
      </p>
    </>
  );
}

/** Loads /profiles/me and renders the form for the caller's role. */
export function ProfileView({ role }: { role: "PRODUCER" | "RIGHTS_HOLDER" }) {
  const profile = useMyProfile();
  return (
    <QueryView
      query={profile}
      loadingLabel="LOADING PROFILE..."
      errorTitle="Couldn't load your profile"
      isEmpty={(data: MyProfile) => data.type !== role}
      empty={<EmptyPanel title="This account has no profile of this kind" />}
    >
      {(data) =>
        data.type === "PRODUCER" ? (
          <ProducerProfileFormView profile={data.profile} />
        ) : (
          <RightsHolderProfileFormView profile={data.profile} />
        )
      }
    </QueryView>
  );
}

function ProducerProfileFormView({ profile }: { profile: ProducerProfile }) {
  const genres = useGenres();
  const update = useUpdateProfile();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState("");

  const form = useForm<ProducerProfileForm>({
    resolver: zodResolver(producerProfileFormSchema),
    defaultValues: {
      displayName: profile.displayName,
      biography: profile.biography ?? "",
      preferredGenreIds: profile.preferredGenres.map((genre) => genre.id),
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    setSaved("");
    try {
      await update.mutateAsync(toProducerProfileBody(values));
      form.reset(values);
      setSaved("Profile saved.");
      toast.success("Profile saved.");
    } catch (caught) {
      if (!applyServerErrors(caught, form.setError, ["displayName", "biography", "preferredGenreIds"])) {
        setError(getErrorMessage(caught));
      }
    }
  });

  return (
    <Form aria-label="Producer profile" validationBehavior="aria" className="max-w-2xl space-y-6" onSubmit={(event) => void onSubmit(event)}>
      <FormTextField
        control={form.control}
        name="displayName"
        label="Display name"
        autoComplete="nickname"
        description="Shown to rights holders on your requests and licenses."
      />
      <FormTextField control={form.control} name="biography" label="Bio" rows={5} description="Optional. Up to 2,000 characters." />

      <Controller
        control={form.control}
        name="preferredGenreIds"
        render={({ field, fieldState }) => (
          <CheckboxGroup
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            isInvalid={fieldState.invalid}
            validationBehavior="aria"
            isDisabled={!genres.data}
          >
            <Label>Preferred genres</Label>
            <Description>
              {genres.isError ? "Genres couldn't be loaded." : "Up to 10. Used to tailor what you see."}
            </Description>
            <div className="grid gap-2 sm:grid-cols-2">
              {(genres.data ?? []).map((genre) => (
                <Checkbox key={genre.id} value={genre.id}>
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    {genre.name}
                  </Checkbox.Content>
                </Checkbox>
              ))}
            </div>
            <FieldError>{fieldState.error?.message}</FieldError>
          </CheckboxGroup>
        )}
      />

      <SaveFeedback error={error} saved={saved} />
      <Button type="submit" isPending={update.isPending} isDisabled={!form.formState.isDirty}>
        Save profile
      </Button>
    </Form>
  );
}

function RightsHolderProfileFormView({ profile }: { profile: RightsHolderProfile }) {
  const update = useUpdateProfile();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState("");

  const form = useForm<RightsHolderProfileForm>({
    resolver: zodResolver(rightsHolderProfileFormSchema),
    defaultValues: { organizationName: profile.organizationName, biography: profile.biography ?? "" },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    setSaved("");
    try {
      await update.mutateAsync(toRightsHolderProfileBody(values));
      form.reset(values);
      setSaved("Profile saved.");
      toast.success("Profile saved.");
    } catch (caught) {
      if (!applyServerErrors(caught, form.setError, ["organizationName", "biography"])) {
        setError(getErrorMessage(caught));
      }
    }
  });

  return (
    <div className="max-w-2xl space-y-8">
      <div className="space-y-2 border-2 border-ink p-4">
        <p className="caps text-muted">Verification</p>
        <VerificationBadge status={profile.verificationStatus} size="md" withNote />
        <p className="text-xs text-muted">Only an admin's review of your evidence changes this.</p>
      </div>
      <Form aria-label="Rights holder profile" validationBehavior="aria" className="space-y-6" onSubmit={(event) => void onSubmit(event)}>
        <FormTextField
          control={form.control}
          name="organizationName"
          label="Organization name"
          autoComplete="organization"
          description="The label, publisher or artist name producers see on your listings."
        />
        <FormTextField control={form.control} name="biography" label="Bio" rows={5} description="Optional. Up to 2,000 characters." />
        <SaveFeedback error={error} saved={saved} />
        <Button type="submit" isPending={update.isPending} isDisabled={!form.formState.isDirty}>
          Save profile
        </Button>
      </Form>
    </div>
  );
}
