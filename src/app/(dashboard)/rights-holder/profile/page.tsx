import type { Metadata } from "next";
import { ProfileView } from "@/components/features/workspace/profile-forms";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Profile" };

export default async function RightsHolderProfilePage() {
  await requireWorkspaceUser("RIGHTS_HOLDER", "/rights-holder/profile");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Rights holder workspace"
        title="Profile."
        description="How you appear to producers on your listings."
      />
      <ProfileView role="RIGHTS_HOLDER" />
    </>
  );
}
