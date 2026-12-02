"use client";

import { buttonVariants } from "@heroui/styles";
import { ArrowLeft } from "lucide-react";
import NextLink from "next/link";
import { DetailCell } from "@/components/features/workspace/workspace-ui";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { LicensingStatusBadge } from "@/components/ui/status-badge";
import { VerificationBadge } from "@/components/ui/verification-badge";
import { useLicensingRequest, useOffers } from "@/hooks/use-licensing";
import { isApiError } from "@/lib/api-client";
import { formatPrice } from "@/lib/money";
import { describeTurn, type Party } from "@/lib/negotiation";
import { ROUTES } from "@/lib/routes";
import { LicenseSummaryCard } from "./license-summary-card";
import { NegotiationActionPanel } from "./negotiation-action-panel";
import { formatDateTime, LICENSE_TYPE_LABELS, OfferThread } from "./offer-thread";
import { RequestTimeline } from "./request-timeline";

/** One licensing request, as seen by its producer or its rights holder. */
export function RequestDetailView({ id, party }: { id: string; party: Party }) {
  const request = useLicensingRequest(id);
  const offers = useOffers(id);
  const listHref = party === "PRODUCER" ? "/producer/requests" : "/rights-holder/requests";

  const backLink = (
    <NextLink href={listHref} className="inline-flex items-center gap-2 caps underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" />
      All requests
    </NextLink>
  );

  if (request.isError && isApiError(request.error) && request.error.status === 404) {
    return (
      <div className="space-y-6">
        {backLink}
        <EmptyPanel title="Request not found">
          <p>It may have been removed, or it belongs to another account.</p>
          <NextLink href={listHref} className={buttonVariants({ variant: "secondary" })}>
            Back to requests
          </NextLink>
        </EmptyPanel>
      </div>
    );
  }

  const combined = {
    isPending: request.isPending || offers.isPending,
    isError: request.isError || offers.isError,
    error: request.error ?? offers.error,
    data: request.data && offers.data ? { request: request.data, offers: offers.data } : undefined,
    refetch: () => Promise.all([request.refetch(), offers.refetch()]),
  };

  return (
    <div className="space-y-6">
      {backLink}
      <QueryView query={combined} loadingLabel="LOADING REQUEST..." errorTitle="Couldn't load this request">
        {({ request: data, offers: offerList }) => (
          <div className="space-y-8">
            <header className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <LicensingStatusBadge status={data.status} size="md" />
                <span className="font-data text-xs text-muted">{data.id}</span>
              </div>
              <h1 className="text-display text-[clamp(2.5rem,6vw,4.5rem)]">{data.sample.title}</h1>
              <p className="text-sm">{describeTurn(data.status, party)}</p>
            </header>

            <div className="grid gap-8 xl:grid-cols-[1.4fr_1fr]">
              <div className="min-w-0 space-y-8">
                <dl className="grid border-s-2 border-t-2 border-ink sm:grid-cols-2 lg:grid-cols-3">
                  {party === "PRODUCER" ? (
                    <DetailCell label="Rights holder">
                      <span className="block">{data.sample.rightsHolder.organizationName}</span>
                      <VerificationBadge status={data.sample.rightsHolder.verificationStatus} withNote />
                    </DetailCell>
                  ) : (
                    <DetailCell label="Producer">{data.producer.displayName}</DetailCell>
                  )}
                  <DetailCell label="License type">{LICENSE_TYPE_LABELS[data.requestedLicenseType]}</DetailCell>
                  <DetailCell label="Proposed price">
                    <span className="font-data">{formatPrice(data.proposedPriceMinor, data.currency)}</span>
                  </DetailCell>
                  <DetailCell label="Listed price">
                    <span className="font-data">{formatPrice(data.sample.priceMinor, data.sample.currency)}</span>
                  </DetailCell>
                  <DetailCell label="Sent">
                    <span className="font-data text-xs">{formatDateTime(data.createdAt)}</span>
                  </DetailCell>
                  <DetailCell label={data.license ? "Issued" : "Expires"}>
                    <span className="font-data text-xs">
                      {formatDateTime(data.license ? data.license.issuedAt : data.expiresAt)}
                    </span>
                  </DetailCell>
                </dl>

                <section aria-labelledby="usage-title" className="space-y-3">
                  <h2 id="usage-title" className="caps">
                    Intended usage
                  </h2>
                  <p className="text-sm whitespace-pre-line">{data.intendedUsage}</p>
                  <h2 className="caps">Project</h2>
                  <p className="text-sm whitespace-pre-line">{data.projectDescription}</p>
                  <NextLink
                    href={ROUTES.sample(data.sample.id)}
                    className="inline-block text-sm font-semibold underline underline-offset-4"
                  >
                    View the sample listing
                  </NextLink>
                </section>

                <OfferThread request={data} offers={offerList} />

                {data.license ? <LicenseSummaryCard request={data} /> : null}
              </div>

              <aside aria-label="Request actions and history" className="min-w-0 space-y-8">
                <NegotiationActionPanel request={data} offers={offerList} party={party} />
                <RequestTimeline request={data} offers={offerList} />
                <p className="text-xs text-muted">{data.legalNotice}</p>
              </aside>
            </div>
          </div>
        )}
      </QueryView>
    </div>
  );
}
