import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestsList } from "@/components/features/licensing/requests-list";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Requests" };

/** The filter and page live in the URL, read with useSearchParams, hence the Suspense boundary. */
export default async function RightsHolderRequestsPage() {
  await requireWorkspaceUser("RIGHTS_HOLDER", "/rights-holder/requests");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Rights holder workspace"
        title="Requests."
        description="Clearance requests producers have sent for your samples."
      />
      <Suspense fallback={<BrutalistLoader size="sm" label="LOADING REQUESTS..." />}>
        <RequestsList party="RIGHTS_HOLDER" />
      </Suspense>
    </>
  );
}
