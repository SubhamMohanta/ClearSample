import type { Metadata } from "next";
import { Suspense } from "react";
import { UsersTable } from "@/components/features/admin/users-table";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsersPage() {
  const user = await requireWorkspaceUser("ADMIN", "/admin/users");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Admin workspace"
        title="Users."
        description="Find accounts, and suspend or reactivate them. Roles can't be changed here."
      />
      <Suspense fallback={<BrutalistLoader size="sm" label="LOADING USERS..." />}>
        <UsersTable currentUserId={user.id} />
      </Suspense>
    </>
  );
}
