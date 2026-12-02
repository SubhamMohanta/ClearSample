"use client";

import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CataloguePagination } from "@/components/features/samples/catalogue-pagination";
import { FilterLinks } from "@/components/features/workspace/workspace-ui";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { LICENSING_STATUS_META, LicensingStatusBadge } from "@/components/ui/status-badge";
import { LicensingRequestStatus } from "@/generated/prisma/enums";
import { type LicensingRequest, useLicensingRequests } from "@/hooks/use-licensing";
import { formatPrice } from "@/lib/money";
import type { Party } from "@/lib/negotiation";
import { ROUTES } from "@/lib/routes";
import { formatDateTime, LICENSE_TYPE_LABELS } from "./offer-thread";

const STATUS_VALUES = Object.values(LicensingRequestStatus);

function parseStatus(value: string | null): LicensingRequestStatus | undefined {
  return STATUS_VALUES.find((status) => status === value);
}

/** Where a participant opens one request. */
export function requestHref(party: Party, id: string): string {
  return `${party === "PRODUCER" ? "/producer" : "/rights-holder"}/requests/${id}`;
}

/**
 * A participant's licensing requests: status filter links, a table, and page
 * controls. Filter and page live in the URL (?status=&page=).
 */
export function RequestsList({ party }: { party: Party }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const status = parseStatus(searchParams.get("status"));
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  const requests = useLicensingRequests({ status, page, pageSize: 20 });

  const hrefFor = (value: string, nextPage = 1) => {
    const params = new URLSearchParams();
    if (value !== "ALL") params.set("status", value);
    if (nextPage > 1) params.set("page", String(nextPage));
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  return (
    <>
      <FilterLinks
        label="Filter requests by status"
        active={status ?? "ALL"}
        hrefFor={(value) => hrefFor(value)}
        options={[
          { value: "ALL", label: "All" },
          ...STATUS_VALUES.map((value) => ({ value, label: LICENSING_STATUS_META[value].label })),
        ]}
      />

      <QueryView
        query={requests}
        loadingLabel="LOADING REQUESTS..."
        errorTitle="Couldn't load your requests"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyPanel title={status ? `No ${LICENSING_STATUS_META[status].label.toLowerCase()} requests` : "No requests yet"}>
            {party === "PRODUCER" ? (
              <p>
                Find a sample in the{" "}
                <NextLink href={ROUTES.samples} className="font-semibold text-foreground underline underline-offset-4">
                  catalogue
                </NextLink>{" "}
                and send a clearance request from its page.
              </p>
            ) : (
              <p>Requests from producers for your published samples appear here.</p>
            )}
          </EmptyPanel>
        }
      >
        {(data) => (
          <div className="space-y-6">
            <RequestsTable party={party} items={data.items} />
            <CataloguePagination meta={data.meta} onPageChange={(next) => router.push(hrefFor(status ?? "ALL", next))} />
          </div>
        )}
      </QueryView>
    </>
  );
}

export function RequestsTable({ party, items }: { party: Party; items: LicensingRequest[] }) {
  return (
    // The table can be wider than a phone screen; the region scrolls and is keyboard-focusable.
    <div role="region" aria-label="Licensing requests" tabIndex={0} className="overflow-x-auto border-2 border-ink outline-none focus-visible:ring-2 focus-visible:ring-focus">
      <table className="w-full min-w-[44rem] border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-ink bg-default text-start">
            <th scope="col" className="px-3 py-2 text-start caps">Sample</th>
            <th scope="col" className="px-3 py-2 text-start caps">{party === "PRODUCER" ? "Rights holder" : "Producer"}</th>
            <th scope="col" className="px-3 py-2 text-start caps">Proposed</th>
            <th scope="col" className="px-3 py-2 text-start caps">Type</th>
            <th scope="col" className="px-3 py-2 text-start caps">Status</th>
            <th scope="col" className="px-3 py-2 text-start caps">Updated</th>
          </tr>
        </thead>
        <tbody>
          {items.map((request) => (
            <tr key={request.id} className="border-b-2 border-ink last:border-b-0">
              <td className="px-3 py-3">
                <NextLink
                  href={requestHref(party, request.id)}
                  className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline focus-visible:underline"
                >
                  {request.sample.title}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </NextLink>
              </td>
              <td className="px-3 py-3">
                {party === "PRODUCER" ? request.sample.rightsHolder.organizationName : request.producer.displayName}
              </td>
              <td className="px-3 py-3 font-data">{formatPrice(request.proposedPriceMinor, request.currency)}</td>
              <td className="px-3 py-3">{LICENSE_TYPE_LABELS[request.requestedLicenseType]}</td>
              <td className="px-3 py-3">
                <LicensingStatusBadge status={request.status} size="sm" />
              </td>
              <td className="px-3 py-3 font-data text-xs text-muted">{formatDateTime(request.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
