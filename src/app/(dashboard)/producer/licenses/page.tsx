import type { Metadata } from "next";
import { Suspense } from "react";
import { LicensesList } from "@/components/features/licensing/licenses-list";
import { WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Licenses" };

export default async function ProducerLicensesPage() {
  await requireWorkspaceUser("PRODUCER", "/producer/licenses");
  return (
    <>
      <WorkspacePageHeader
        eyebrow="Producer workspace"
        title="Licenses."
        description="Every approved request and the terms that were agreed. Print or download a record of each."
      />
      <Suspense fallback={<BrutalistLoader size="sm" label="LOADING LICENSES..." />}>
        <LicensesList />
      </Suspense>
    </>
  );
}
