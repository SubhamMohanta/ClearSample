"use client";

import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import type { ReactNode } from "react";
import { formatDateTime } from "@/components/features/licensing/offer-thread";
import { KpiCard, KpiGrid, WorkspacePageHeader } from "@/components/features/workspace/workspace-ui";
import { EmptyPanel, ErrorPanel, QueryView } from "@/components/ui/query-view";
import { useAdminUserCounts, useAdminVerifications, useAuditLogs } from "@/hooks/use-admin";
import { AuditLogTable } from "./audit-log-viewer";

/**
 * The admin's starting point: account numbers, the verification queue and the
 * latest audit activity, each linking to its full view. The API has no stats
 * endpoint, so every number is the `meta.total` of a one-row list request.
 */
export function AdminOverview({ firstName }: { firstName: string }) {
  const users = useAdminUserCounts();
  const pendingQueue = useAdminVerifications({ status: "PENDING", page: 1, pageSize: 5 });
  const latestAudit = useAuditLogs({ page: 1, pageSize: 5 });

  const { counts } = users;
  const roleHint =
    counts.PRODUCER === undefined || counts.RIGHTS_HOLDER === undefined || counts.ADMIN === undefined
      ? undefined
      : `${counts.PRODUCER} producers · ${counts.RIGHTS_HOLDER} rights holders · ${counts.ADMIN} admins`;
  const newestEntry = latestAudit.data?.items[0];

  return (
    <div className="space-y-10">
      <WorkspacePageHeader eyebrow="Admin workspace" title={`Hello, ${firstName}.`} />

      {users.isError || pendingQueue.isError || latestAudit.isError ? (
        <ErrorPanel
          title="Couldn't load the numbers"
          error={users.error ?? pendingQueue.error ?? latestAudit.error}
          onRetry={() => void Promise.all([users.refetch(), pendingQueue.refetch(), latestAudit.refetch()])}
        />
      ) : (
        <KpiGrid>
          <KpiCard label="Users" value={counts.ALL} hint={roleHint} href="/admin/users" />
          <KpiCard
            label="Pending verifications"
            value={pendingQueue.data?.meta.total}
            hint="Ownership evidence waiting for review"
            href="/admin/verifications"
            tone="attention"
          />
          <KpiCard
            label="Audit entries"
            value={latestAudit.data?.meta.total}
            hint={newestEntry ? `Latest ${formatDateTime(newestEntry.createdAt)}` : "Every recorded action"}
            href="/admin/audit-logs"
          />
        </KpiGrid>
      )}

      <PreviewSection id="queue" title="Waiting for review" href="/admin/verifications" linkLabel="Open the queue">
        <QueryView
          query={pendingQueue}
          loadingLabel="LOADING QUEUE..."
          errorTitle="Couldn't load the queue"
          isEmpty={(data) => data.items.length === 0}
          empty={<EmptyPanel title="Nothing waiting for review" />}
        >
          {(data) => (
            <ul className="border-2 border-ink">
              {data.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink px-4 py-3 last:border-b-0"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">{item.rightsHolder.organizationName}</span>
                    <span className="block font-data text-xs break-all text-muted">{item.rightsHolder.user.email}</span>
                  </span>
                  <time dateTime={item.submittedAt} className="font-data text-xs text-muted">
                    Sent {formatDateTime(item.submittedAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </PreviewSection>

      <PreviewSection id="activity" title="Latest activity" href="/admin/audit-logs" linkLabel="Full audit log">
        <QueryView
          query={latestAudit}
          loadingLabel="LOADING ACTIVITY..."
          errorTitle="Couldn't load the audit log"
          isEmpty={(data) => data.items.length === 0}
          empty={<EmptyPanel title="No activity recorded yet" />}
        >
          {(data) => <AuditLogTable entries={data.items} />}
        </QueryView>
      </PreviewSection>
    </div>
  );
}

function PreviewSection({
  id,
  title,
  href,
  linkLabel,
  children,
}: {
  id: string;
  title: string;
  href: string;
  linkLabel: string;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="caps">
          {title}
        </h2>
        <NextLink href={href} className="inline-flex items-center gap-1 caps underline-offset-4 hover:underline focus-visible:underline">
          {linkLabel}
          <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </NextLink>
      </div>
      {children}
    </section>
  );
}
