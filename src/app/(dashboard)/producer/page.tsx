import type { Metadata } from "next";
import { ProducerOverview } from "@/components/features/workspace/overviews";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Overview" };

export default async function ProducerOverviewPage() {
  const user = await requireWorkspaceUser("PRODUCER", "/producer");
  const firstName = user.name.split(" ")[0] ?? user.name;
  return <ProducerOverview firstName={firstName} />;
}
