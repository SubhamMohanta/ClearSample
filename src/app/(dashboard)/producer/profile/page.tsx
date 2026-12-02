import type { Metadata } from "next";
import { ProfileView } from "@/components/features/workspace/profile-forms";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Profile" };

export default async function ProducerProfilePage() {
  await requireWorkspaceUser("PRODUCER", "/producer/profile");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Producer workspace"
        title="Profile."
        description="How you appear to rights holders on requests and licenses."
      />
      <ProfileView role="PRODUCER" />
    </>
  );
}
