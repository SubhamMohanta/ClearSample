import type { Metadata } from "next";
import { VerificationView } from "@/components/features/workspace/verification-view";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Verification" };

export default async function RightsHolderVerificationPage() {
  await requireWorkspaceUser("RIGHTS_HOLDER", "/rights-holder/verification");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Rights holder workspace"
        title="Verification."
        description="An admin reviews your ownership evidence. Verification unlocks publishing and approving requests."
      />
      <VerificationView />
    </>
  );
}
