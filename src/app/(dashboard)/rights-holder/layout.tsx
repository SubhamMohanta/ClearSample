import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

/**
 * /rights-holder/* is only for RIGHTS_HOLDER accounts. Signed-out visitors go to /login;
 * other roles go to their own workspace. Every page below repeats the check,
 * because Next.js does not re-run a layout on client-side navigation.
 */
export default async function RightsHolderLayout({ children }: { children: ReactNode }) {
  const user = await requireWorkspaceUser("RIGHTS_HOLDER");
  return (
    <DashboardShell user={{ name: user.name, email: user.email, role: user.role }}>
      {children}
    </DashboardShell>
  );
}
