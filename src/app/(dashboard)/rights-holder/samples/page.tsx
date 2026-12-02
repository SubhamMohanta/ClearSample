import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnSamples } from "@/components/features/samples/own-samples";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { requireWorkspaceUser } from "@/lib/workspace-auth";

export const metadata: Metadata = { title: "Samples" };

export default async function RightsHolderSamplesPage() {
  await requireWorkspaceUser("RIGHTS_HOLDER", "/rights-holder/samples");
  return (
    <Suspense fallback={<BrutalistLoader size="sm" label="LOADING SAMPLES..." />}>
      <OwnSamples />
    </Suspense>
  );
}
