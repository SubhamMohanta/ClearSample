import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isSelfRegisterRole } from "@/components/features/auth/auth-schemas";
import { AuthPanel } from "@/components/features/auth/auth-panel";
import { RegisterForm } from "@/components/features/auth/register-form";
import { DEFAULT_AUTHENTICATED_ROUTE, getSafeCallbackUrl } from "@/lib/redirect";
import { getSignedInUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Create an account" };

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * /register. `?role=PRODUCER` or `?role=RIGHTS_HOLDER` (from the landing
 * page's "Pick your side" links) preselects the account type. Any other value
 * is ignored, so the URL can never offer ADMIN. A safe `?callbackUrl=` is
 * where the new user lands after signing up.
 */
export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const { role, callbackUrl: rawCallbackUrl } = await searchParams;
  const callbackUrl = getSafeCallbackUrl(typeof rawCallbackUrl === "string" ? rawCallbackUrl : null);

  const user = await getSignedInUser();
  if (user) redirect(callbackUrl ?? DEFAULT_AUTHENTICATED_ROUTE);

  return (
    <AuthPanel
      title={
        <>
          Create
          <br />
          account.
        </>
      }
      intro={
        <>
          <p>Producers request clearance. Rights holders list music and answer requests.</p>
          <p>Admin accounts can't be created here.</p>
        </>
      }
    >
      <RegisterForm
        defaultRole={isSelfRegisterRole(role) ? role : undefined}
        callbackUrl={callbackUrl ?? undefined}
      />
    </AuthPanel>
  );
}
