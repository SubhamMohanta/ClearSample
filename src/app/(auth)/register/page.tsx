import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isSelfRegisterRole } from "@/components/features/auth/auth-schemas";
import { AuthPanel } from "@/components/features/auth/auth-panel";
import { RegisterForm } from "@/components/features/auth/register-form";
import { DASHBOARD_BY_ROLE } from "@/lib/routes";
import { getSignedInUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Create an account" };

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * /register. `?role=PRODUCER` or `?role=RIGHTS_HOLDER` (from the landing
 * page's "Pick your side" links) preselects the account type. Any other value
 * is ignored, so the URL can never offer ADMIN.
 */
export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const user = await getSignedInUser();
  if (user) redirect(DASHBOARD_BY_ROLE[user.role]);

  const { role } = await searchParams;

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
      <RegisterForm defaultRole={isSelfRegisterRole(role) ? role : undefined} />
    </AuthPanel>
  );
}
