"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Button,
  Description,
  FieldError,
  Form,
  Label,
  Radio,
  RadioGroup,
} from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { FormTextField } from "@/components/ui/form-text-field";
import { fetchSessionUser, SESSION_QUERY_KEY } from "@/hooks/use-current-user";
import { apiClient, getErrorMessage, isApiError } from "@/lib/api-client";
import { DASHBOARD_BY_ROLE, ROUTES } from "@/lib/routes";
import {
  type RegisterFormOutput,
  type RegisterFormValues,
  registerFormSchema,
  type SelfRegisterRole,
} from "./auth-schemas";
import { signInWithCredentials } from "./sign-in";

const ROLE_OPTIONS: { value: SelfRegisterRole; label: string; description: string }[] = [
  { value: "PRODUCER", label: "Producer", description: "I want to sample music." },
  { value: "RIGHTS_HOLDER", label: "Rights holder", description: "I own masters or publishing." },
];

/** Fields the server can report errors on, in the order they appear. */
const SERVER_FIELDS = ["name", "email", "password", "role"] as const;

/**
 * Account registration.
 *
 * Creates the account through POST /api/v1/auth/register, then signs in with
 * the same details and opens the new workspace. If that automatic sign-in
 * fails, the account still exists, so the user is sent to the login page.
 */
export function RegisterForm({ defaultRole }: { defaultRole?: SelfRegisterRole }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<RegisterFormValues, unknown, RegisterFormOutput>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      role: defaultRole,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    try {
      await apiClient.post("/api/v1/auth/register", {
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
      });
    } catch (error) {
      if (isApiError(error) && error.status === 409) {
        setError("email", { message: error.message }, { shouldFocus: true });
        return;
      }
      if (isApiError(error) && error.code === "VALIDATION_ERROR") {
        const fieldErrors = error.fieldErrors;
        let matchedField = false;
        for (const field of SERVER_FIELDS) {
          const message = fieldErrors[field];
          if (message) {
            setError(field, { message }, { shouldFocus: !matchedField });
            matchedField = true;
          }
        }
        if (matchedField) return;
      }
      setFormError(getErrorMessage(error));
      return;
    }

    const outcome = await signInWithCredentials({ email: values.email, password: values.password });
    if (outcome !== "ok") {
      router.push(`${ROUTES.login}?registered=1`);
      return;
    }

    try {
      const user = await queryClient.fetchQuery({
        queryKey: SESSION_QUERY_KEY,
        queryFn: fetchSessionUser,
        staleTime: 0,
      });
      router.replace(user ? DASHBOARD_BY_ROLE[user.role] : `${ROUTES.login}?registered=1`);
      router.refresh();
    } catch {
      router.push(`${ROUTES.login}?registered=1`);
    }
  });

  return (
    <div className="space-y-6">
      <Form
        aria-label="Create an account"
        validationBehavior="aria"
        className="flex flex-col gap-5"
        onSubmit={(event) => void onSubmit(event)}
      >
        <Controller
          control={control}
          name="role"
          render={({ field, fieldState }) => (
            <RadioGroup
              name={field.name}
              value={field.value ?? null}
              onChange={field.onChange}
              isInvalid={fieldState.invalid}
              validationBehavior="aria"
              className="gap-3"
            >
              <Label>I am a…</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {ROLE_OPTIONS.map((option) => (
                  <Radio
                    key={option.value}
                    value={option.value}
                    className="border-2 border-ink p-4 transition-shadow has-[input:checked]:shadow-[var(--shadow-hard)]"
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

        <FormTextField control={control} name="name" label="Name" autoComplete="name" />
        <FormTextField
          control={control}
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
        />
        <FormTextField
          control={control}
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          description="At least 10 characters. A long phrase works well."
        />
        <FormTextField
          control={control}
          name="confirmPassword"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
        />

        {formError ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{formError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <Button type="submit" size="lg" fullWidth isPending={isSubmitting}>
          {isSubmitting ? "Creating account…" : "Create account"}
        </Button>
      </Form>

      <p className="text-sm text-muted">
        Already have an account?{" "}
        <NextLink
          href={ROUTES.login}
          className="inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-4"
        >
          Log in
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </NextLink>
      </p>
    </div>
  );
}
