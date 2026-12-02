import type { Metadata } from "next";
import { AdminOverview } from "@/components/features/admin/admin-overview";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminOverviewPage() {
  const user = await requireWorkspaceUser("ADMIN", "/admin");
  const firstName = user.name.split(" ")[0] ?? user.name;
  return <AdminOverview firstName={firstName} />;
}
