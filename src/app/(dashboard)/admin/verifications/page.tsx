import type { Metadata } from "next";
import { Suspense } from "react";
import { VerificationQueue } from "@/components/features/admin/verification-queue";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Verifications" };

/** The tab and page live in the URL, read with useSearchParams, hence the Suspense boundary. */
export default async function AdminVerificationsPage() {
  await requireWorkspaceUser("ADMIN", "/admin/verifications");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Admin workspace"
        title="Verifications."
        description="Rights holders' ownership evidence, oldest first. Approving gives them the Verified badge; every decision needs review notes."
      />
      <Suspense fallback={<BrutalistLoader size="sm" label="LOADING SUBMISSIONS..." />}>
        <VerificationQueue />
      </Suspense>
    </>
  );
}
