import type { Metadata } from "next";
import { WorkspaceOverview } from "@/components/features/workspace/workspace-overview";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Overview" };

export default async function RightsHolderOverviewPage() {
  const user = await requireWorkspaceUser("RIGHTS_HOLDER");
  return <WorkspaceOverview user={{ name: user.name, email: user.email, role: user.role }} />;
}
