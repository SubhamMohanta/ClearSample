"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Button, Form, toast } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { FormTextField } from "@/components/ui/form-text-field";
import { fetchSessionUser, SESSION_QUERY_KEY } from "@/hooks/use-current-user";
import { DEFAULT_AUTHENTICATED_ROUTE, withCallbackUrl } from "@/lib/redirect";
import { ROUTES } from "@/lib/routes";
import { loginFormSchema } from "./auth-schemas";
import { DemoAccountsPanel } from "./demo-accounts-panel";
import { SHOW_DEMO_ACCOUNTS } from "./demo-accounts";
import { SIGN_IN_MESSAGES, signInWithCredentials } from "./sign-in";

/**
 * Email + password login.
 *
 * On success it confirms the session with the server, then returns the user
 * to the page they came from (callbackUrl) or, failing that, the catalogue.
 */
export function LoginForm({
  justRegistered,
  callbackUrl,
}: {
  justRegistered: boolean;
  /** Where to go after logging in instead of the catalogue. Already checked by getSafeCallbackUrl. */
  callbackUrl?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  // Stays true after a successful sign-in, until the next page replaces this one.
  const [isRedirecting, setRedirecting] = useState(false);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    const outcome = await signInWithCredentials(values);
    if (outcome !== "ok") {
      setFormError(SIGN_IN_MESSAGES[outcome]);
      return;
    }

    try {
      const user = await queryClient.fetchQuery({
        queryKey: SESSION_QUERY_KEY,
        queryFn: fetchSessionUser,
        staleTime: 0,
      });
      if (!user) {
        setFormError(SIGN_IN_MESSAGES.invalid);
        return;
      }
      setRedirecting(true);
      // Announced by screen readers; stays visible across the navigation.
      toast.success(`Signed in as ${user.name}.`);
      router.replace(callbackUrl ?? DEFAULT_AUTHENTICATED_ROUTE);
      router.refresh();
    } catch {
      setFormError(SIGN_IN_MESSAGES.unavailable);
    }
  });

  const isBusy = isSubmitting || isRedirecting;

  return (
    <div className="space-y-6">
      {justRegistered ? (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Account created</Alert.Title>
            <Alert.Description>Log in with your new email and password.</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      <div className="relative">
      <Form
        aria-label="Log in"
        validationBehavior="aria"
        className="flex flex-col gap-5"
        onSubmit={(event) => void onSubmit(event)}
      >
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
          autoComplete="current-password"
        />

        {formError ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{formError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <Button type="submit" size="lg" fullWidth isDisabled={isBusy}>
          Log in
        </Button>
      </Form>
        {isBusy ? (
          <div className="absolute -inset-2 z-10 flex items-center justify-center bg-surface/85">
            <BrutalistLoader size="sm" label="SIGNING IN..." />
          </div>
        ) : null}
      </div>

      <p className="text-sm text-muted">
        New to ClearSample?{" "}
        <NextLink
          href={withCallbackUrl(ROUTES.register, callbackUrl)}
          className="inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-4"
        >
          Create an account
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </NextLink>
      </p>

      {SHOW_DEMO_ACCOUNTS ? (
        <DemoAccountsPanel
          onPick={({ email, password }) => {
            setFormError(null);
            setValue("email", email, { shouldValidate: true });
            setValue("password", password, { shouldValidate: true });
          }}
        />
      ) : null}
    </div>
  );
}
