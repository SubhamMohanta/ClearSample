import type { Metadata } from "next";
import { RightsHolderOverview } from "@/components/features/workspace/overviews";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Overview" };

export default async function RightsHolderOverviewPage() {
  const user = await requireWorkspaceUser("RIGHTS_HOLDER", "/rights-holder");
  const firstName = user.name.split(" ")[0] ?? user.name;
  return <RightsHolderOverview firstName={firstName} />;
}
