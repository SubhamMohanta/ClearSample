import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

/**
 * /producer/* is only for PRODUCER accounts. Signed-out visitors go to /login;
 * other roles go to their own workspace. Every page below repeats the check,
 * because Next.js does not re-run a layout on client-side navigation.
 */
export default async function ProducerLayout({ children }: { children: ReactNode }) {
  const user = await requireWorkspaceUser("PRODUCER");
  return (
    <DashboardShell user={{ name: user.name, email: user.email, role: user.role }}>
      {children}
    </DashboardShell>
  );
}
