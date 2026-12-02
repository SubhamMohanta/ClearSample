"use client";

import { buttonVariants } from "@heroui/styles";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CataloguePagination } from "@/components/features/samples/catalogue-pagination";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { useApprovedLicenses } from "@/hooks/use-licensing";
import { ROUTES } from "@/lib/routes";
import { LicenseSummaryCard } from "./license-summary-card";

/**
 * The producer's issued licenses. The API has no separate licenses endpoint:
 * each license is part of its APPROVED licensing request.
 */
export function LicensesList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const licenses = useApprovedLicenses(page);

  return (
    <QueryView
      query={licenses}
      loadingLabel="LOADING LICENSES..."
      errorTitle="Couldn't load your licenses"
      isEmpty={(data) => data.items.length === 0}
      empty={
        <EmptyPanel title="No licenses yet">
          <p>A license appears here once a rights holder approves your request, or you accept their offer.</p>
          <NextLink href={ROUTES.samples} className={buttonVariants({ variant: "secondary" })}>
            Browse the catalogue
          </NextLink>
        </EmptyPanel>
      }
    >
      {(data) => (
        <div className="space-y-6">
          <ul className="space-y-6">
            {data.items.map((request) => (
              <li key={request.id}>
                <LicenseSummaryCard request={request} />
              </li>
            ))}
          </ul>
          <CataloguePagination
            meta={data.meta}
            onPageChange={(next) => router.push(next > 1 ? `${pathname}?page=${next}` : pathname)}
          />
        </div>
      )}
    </QueryView>
  );
}
