import type { Metadata } from "next";
import { Suspense } from "react";
import { SampleCatalogue } from "@/components/features/samples/sample-catalogue";
import { SampleCardSkeleton } from "@/components/features/samples/sample-card";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";

export const metadata: Metadata = {
  title: "Catalogue",
  description: "Search samples by genre, BPM, musical key and price, and request clearance.",
};

/**
 * /samples. The catalogue reads its filters from the URL with
 * useSearchParams, so it renders inside Suspense: the static shell is built
 * ahead of time and the results load in the browser.
 */
export default function SamplesPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-5 p-5 sm:p-8">
          <BrutalistLoader variant="inline" size="sm" label="LOADING CATALOGUE..." />
          <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <SampleCardSkeleton key={index} />
            ))}
          </div>
        </div>
      }
    >
      <SampleCatalogue />
    </Suspense>
  );
}
