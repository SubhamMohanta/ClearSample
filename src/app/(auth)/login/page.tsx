import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/features/auth/auth-panel";
import { LoginForm } from "@/components/features/auth/login-form";
import { DEFAULT_AUTHENTICATED_ROUTE, getSafeCallbackUrl } from "@/lib/redirect";
import { getSignedInUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Log in" };

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * /login. `?callbackUrl=/samples/<id>` returns the user to that page after
 * logging in. The value is read here on the server and passed through
 * getSafeCallbackUrl, so the form only ever receives a checked path.
 * Someone already signed in has no use for this page and goes straight to
 * that callback, or to the catalogue.
 */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { registered, callbackUrl: rawCallbackUrl } = await searchParams;
  const callbackUrl = getSafeCallbackUrl(typeof rawCallbackUrl === "string" ? rawCallbackUrl : null);

  const user = await getSignedInUser();
  if (user) redirect(callbackUrl ?? DEFAULT_AUTHENTICATED_ROUTE);

  return (
    <AuthPanel
      title={
        <>
          Log
          <br />
          in.
        </>
      }
      intro={<p>Use the email and password you signed up with.</p>}
    >
      <LoginForm justRegistered={registered === "1"} callbackUrl={callbackUrl ?? undefined} />
    </AuthPanel>
  );
}
