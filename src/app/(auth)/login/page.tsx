import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/features/auth/auth-panel";
import { LoginForm } from "@/components/features/auth/login-form";
import { DASHBOARD_BY_ROLE } from "@/lib/routes";
import { getSignedInUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Log in" };

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** /login. Someone already signed in goes straight to their workspace. */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getSignedInUser();
  if (user) redirect(DASHBOARD_BY_ROLE[user.role]);

  const { registered } = await searchParams;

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
      <LoginForm justRegistered={registered === "1"} />
    </AuthPanel>
  );
}
