"use client";

import { Alert } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { RequestsTable } from "@/components/features/licensing/requests-list";
import { EmptyPanel, ErrorPanel, QueryView } from "@/components/ui/query-view";
import { VERIFICATION_STATUS_META } from "@/components/ui/status-badge";
import { VerificationBadge } from "@/components/ui/verification-badge";
import { useLicensingRequestCounts, useLicensingRequests } from "@/hooks/use-licensing";
import { useMySamples } from "@/hooks/use-samples";
import { useMyVerification } from "@/hooks/use-verification";
import { actionableStatuses, OPEN_REQUEST_STATUSES } from "@/lib/negotiation";
import { ROUTES } from "@/lib/routes";
import { KpiCard, KpiGrid, WorkspacePageHeader } from "./workspace-ui";

const sum = (values: (number | undefined)[]) =>
  values.some((value) => value === undefined) ? undefined : values.reduce<number>((total, value) => total + (value ?? 0), 0);

function RecentRequests({ party }: { party: "PRODUCER" | "RIGHTS_HOLDER" }) {
  const recent = useLicensingRequests({ page: 1, pageSize: 5 });
  const listHref = party === "PRODUCER" ? "/producer/requests" : "/rights-holder/requests";

  return (
    <section aria-labelledby="recent-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="recent-title" className="caps">
          {party === "PRODUCER" ? "Recent requests" : "Recent incoming requests"}
        </h2>
        <NextLink href={listHref} className="inline-flex items-center gap-1 caps underline-offset-4 hover:underline">
          View all
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </NextLink>
      </div>
      <QueryView
        query={recent}
        loadingLabel="LOADING REQUESTS..."
        errorTitle="Couldn't load recent requests"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyPanel title="Nothing yet">
            {party === "PRODUCER" ? (
              <NextLink href={ROUTES.samples} className={buttonVariants({ variant: "secondary" })}>
                Browse the catalogue
              </NextLink>
            ) : (
              <p>When producers request clearance for your published samples, they appear here.</p>
            )}
          </EmptyPanel>
        }
      >
        {(data) => <RequestsTable party={party} items={data.items} />}
      </QueryView>
    </section>
  );
}

export function ProducerOverview({ firstName }: { firstName: string }) {
  const counts = useLicensingRequestCounts([...OPEN_REQUEST_STATUSES, "APPROVED"]);
  const awaiting = actionableStatuses("PRODUCER")[0] ?? "OFFER_SENT";

  return (
    <div className="space-y-10">
      <WorkspacePageHeader eyebrow="Producer workspace" title={`Hello, ${firstName}.`} />

      {counts.isError ? (
        <ErrorPanel title="Couldn't load your numbers" error={counts.error} onRetry={() => void counts.refetch()} />
      ) : (
        <KpiGrid>
          <KpiCard
            label="Active requests"
            value={sum(OPEN_REQUEST_STATUSES.map((status) => counts.counts[status]))}
            hint="Pending, in review or negotiating"
            href="/producer/requests"
          />
          <KpiCard
            label="Offers awaiting you"
            value={counts.counts[awaiting]}
            hint="Rights holders answered with an offer"
            href={`/producer/requests?status=${awaiting}`}
            tone="attention"
          />
          <KpiCard
            label="Approved licenses"
            value={counts.counts.APPROVED}
            hint="Cleared and on record"
            href="/producer/licenses"
          />
        </KpiGrid>
      )}

      <RecentRequests party="PRODUCER" />
    </div>
  );
}

export function RightsHolderOverview({ firstName }: { firstName: string }) {
  const verification = useMyVerification();
  const allSamples = useMySamples({ pageSize: 1 });
  const published = useMySamples({ status: "PUBLISHED", pageSize: 1 });
  const counts = useLicensingRequestCounts([...actionableStatuses("RIGHTS_HOLDER"), "APPROVED"]);

  const status = verification.data?.verificationStatus;
  const publishedCount = published.data?.meta.total;

  return (
    <div className="space-y-10">
      <WorkspacePageHeader eyebrow="Rights holder workspace" title={`Hello, ${firstName}.`} />

      {verification.isError ? (
        <ErrorPanel
          title="Couldn't load your verification status"
          error={verification.error}
          onRetry={() => void verification.refetch()}
        />
      ) : status && status !== "VERIFIED" ? (
        <Alert status={status === "PENDING" ? "accent" : "warning"}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              <VerificationBadge status={status} size="md" />
            </Alert.Title>
            <Alert.Description>
              {VERIFICATION_STATUS_META[status].description}{" "}
              {status === "PENDING"
                ? "You can prepare drafts meanwhile; publishing and approving requests unlock once you are verified."
                : "Until you are verified you can save drafts, but you can't publish samples or approve requests."}
            </Alert.Description>
            {status !== "PENDING" ? (
              <NextLink href="/rights-holder/verification" className={`${buttonVariants({ size: "sm" })} mt-3`}>
                {status === "REJECTED" ? "Submit new evidence" : "Get verified"}
              </NextLink>
            ) : null}
          </Alert.Content>
        </Alert>
      ) : null}

      {counts.isError || allSamples.isError ? (
        <ErrorPanel
          title="Couldn't load your numbers"
          error={counts.error ?? allSamples.error}
          onRetry={() => void Promise.all([counts.refetch(), allSamples.refetch(), published.refetch()])}
        />
      ) : (
        <KpiGrid>
          <KpiCard
            label="Samples"
            value={allSamples.data?.meta.total}
            hint={publishedCount === undefined ? undefined : `${publishedCount} published`}
            href="/rights-holder/samples"
          />
          <KpiCard
            label="Need your action"
            value={sum(actionableStatuses("RIGHTS_HOLDER").map((s) => counts.counts[s]))}
            hint="New, in review or countered"
            href="/rights-holder/requests"
            tone="attention"
          />
          <KpiCard
            label="Licenses issued"
            value={counts.counts.APPROVED}
            hint="Approved requests"
            href="/rights-holder/requests?status=APPROVED"
          />
        </KpiGrid>
      )}

      <RecentRequests party="RIGHTS_HOLDER" />
    </div>
  );
}
