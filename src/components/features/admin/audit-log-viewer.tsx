"use client";

import { Button, Chip, Input, Label, ListBox, Select, TextField } from "@heroui/react";
import { ChevronDown, Filter, RotateCcw, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { formatDateTime } from "@/components/features/licensing/offer-thread";
import { CataloguePagination } from "@/components/features/samples/catalogue-pagination";
import { ColumnHeader, TableRegion } from "@/components/features/workspace/workspace-ui";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { RoleBadge } from "@/components/ui/role-badge";
import { type AuditLogEntry, useAuditLogs } from "@/hooks/use-admin";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  type AuditLogParams,
  auditActionLabel,
  buildFilterHref,
  ENTITY_TYPE_LABELS,
  entityTypeLabel,
  formatMetadata,
  parseAuditParams,
} from "./admin-schemas";

const ANY = "__any__";

/**
 * The audit log, newest first, with filters for action, entity type, entity
 * id and actor (all in the URL). Each row's metadata opens as formatted JSON
 * in a row underneath. The API identifies actors by id, name and role.
 */
export function AuditLogViewer() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = parseAuditParams(searchParams);

  const logs = useAuditLogs({
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    actorId: params.actorId,
    page: params.page,
    pageSize: 25,
  });

  const navigate = (patch: Partial<AuditLogParams>) => {
    const next = { ...params, page: 1, ...patch };
    router.replace(buildFilterHref(pathname, next), { scroll: false });
  };

  const hasFilters = Boolean(params.action || params.entityType || params.entityId || params.actorId);
  const actorName = params.actorId
    ? logs.data?.items.find((entry) => entry.actor?.id === params.actorId)?.actor?.name
    : undefined;

  return (
    <>
      <AuditFilters params={params} onChange={navigate} />

      {hasFilters ? (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          {params.actorId ? (
            <span className="inline-flex items-center gap-2 border-2 border-ink px-3 py-1 text-xs">
              <span className="caps">Actor</span>
              <span className="font-data break-all">{actorName ?? params.actorId}</span>
              <button
                type="button"
                onClick={() => navigate({ actorId: undefined })}
                aria-label="Remove the actor filter"
                className="inline-flex size-6 items-center justify-center outline-none hover:bg-default focus-visible:ring-2 focus-visible:ring-focus"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          ) : null}
          <Button size="sm" variant="ghost" onPress={() => router.replace(pathname, { scroll: false })}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Clear filters
          </Button>
        </div>
      ) : null}

      <QueryView
        query={logs}
        loadingLabel="LOADING AUDIT LOG..."
        errorTitle="Couldn't load the audit log"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyPanel title={hasFilters ? "No entries match these filters" : "The audit log is empty"}>
            {hasFilters ? <p>Try another action or entity type, or clear the filters.</p> : null}
          </EmptyPanel>
        }
      >
        {(data) => (
          <div className="space-y-6">
            <AuditLogTable entries={data.items} onFilterActor={(actorId) => navigate({ actorId })} />
            <CataloguePagination meta={data.meta} onPageChange={(page) => navigate({ ...params, page })} />
          </div>
        )}
      </QueryView>
    </>
  );
}

export function AuditActionBadge({ action }: { action: string }) {
  return (
    <Chip size="sm" variant="soft" color={action === "LICENSE_REVOKED" ? "danger" : "default"}>
      <Chip.Label>{auditActionLabel(action)}</Chip.Label>
    </Chip>
  );
}

/** The audit table. `onFilterActor` adds a "show only this actor" control to each actor. */
export function AuditLogTable({
  entries,
  onFilterActor,
}: {
  entries: AuditLogEntry[];
  onFilterActor?: (actorId: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <TableRegion label="Audit log entries">
      <table className="w-full min-w-[52rem] border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-ink bg-default">
            <ColumnHeader>Time</ColumnHeader>
            <ColumnHeader>Actor</ColumnHeader>
            <ColumnHeader>Action</ColumnHeader>
            <ColumnHeader>Entity</ColumnHeader>
            <ColumnHeader>Entity ID</ColumnHeader>
            <ColumnHeader>Metadata</ColumnHeader>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const metadata = formatMetadata(entry.metadata);
            const isOpen = openId === entry.id;
            const panelId = `metadata-${entry.id}`;
            return (
              <Fragment key={entry.id}>
                <tr className="border-b-2 border-ink align-top">
                  <td className="px-3 py-3 font-data text-xs whitespace-nowrap">
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                  </td>
                  <td className="px-3 py-3">
                    {entry.actor ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="font-semibold">{entry.actor.name}</span>
                        <span className="whitespace-nowrap">
                          <RoleBadge role={entry.actor.role} size="sm" />
                        </span>
                        {onFilterActor ? (
                          <button
                            type="button"
                            onClick={() => entry.actor && onFilterActor(entry.actor.id)}
                            className="inline-flex items-center gap-1 text-xs text-muted underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            <Filter aria-hidden="true" className="size-3" />
                            Only this actor
                            <span className="sr-only">: {entry.actor.name}</span>
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <span className="caps text-muted">System</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <AuditActionBadge action={entry.action} />
                  </td>
                  <td className="px-3 py-3">{entityTypeLabel(entry.entityType)}</td>
                  <td className="px-3 py-3 font-data text-xs break-all">{entry.entityId}</td>
                  <td className="px-3 py-3">
                    {metadata ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenId(isOpen ? null : entry.id)}
                        className="inline-flex items-center gap-1 caps outline-none underline-offset-4 hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        {isOpen ? "Hide" : "View"}
                        <span className="sr-only"> metadata for {auditActionLabel(entry.action)}</span>
                        <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                      </button>
                    ) : (
                      <span className="text-xs text-muted">None</span>
                    )}
                  </td>
                </tr>
                {metadata && isOpen ? (
                  <tr id={panelId} className="border-b-2 border-ink bg-default">
                    <td colSpan={6} className="px-3 py-3">
                      <pre className="max-h-80 overflow-auto font-data text-xs whitespace-pre-wrap break-all">
                        {metadata}
                      </pre>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </TableRegion>
  );
}

function AuditFilters({
  params,
  onChange,
}: {
  params: AuditLogParams;
  onChange: (patch: Partial<AuditLogParams>) => void;
}) {
  const [entityText, setEntityText] = useState(params.entityId ?? "");
  const debounced = useDebouncedValue(entityText, 400);

  useEffect(() => {
    const value = debounced.trim();
    if (value !== (params.entityId ?? "") && value.length <= 64) onChange({ entityId: value || undefined });
  }, [debounced]);

  useEffect(() => {
    if ((params.entityId ?? "") !== debounced.trim()) setEntityText(params.entityId ?? "");
  }, [params.entityId]);

  return (
    <div className="mb-4 grid gap-4 border-2 border-ink p-4 md:grid-cols-3">
      <Select
        fullWidth
        value={params.action ?? ANY}
        onChange={(key) =>
          onChange({ action: key === ANY || key === null ? undefined : (String(key) as AuditLogParams["action"]) })
        }
      >
        <Label>Action</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id={ANY} textValue="All actions">
              All actions
              <ListBox.ItemIndicator />
            </ListBox.Item>
            {AUDIT_ACTIONS.map((action) => (
              <ListBox.Item key={action} id={action} textValue={AUDIT_ACTION_LABELS[action]}>
                {AUDIT_ACTION_LABELS[action]}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>

      <Select
        fullWidth
        value={params.entityType ?? ANY}
        onChange={(key) =>
          onChange({
            entityType: key === ANY || key === null ? undefined : (String(key) as AuditLogParams["entityType"]),
          })
        }
      >
        <Label>Entity type</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id={ANY} textValue="All entity types">
              All entity types
              <ListBox.ItemIndicator />
            </ListBox.Item>
            {AUDIT_ENTITY_TYPES.map((type) => (
              <ListBox.Item key={type} id={type} textValue={ENTITY_TYPE_LABELS[type]}>
                {ENTITY_TYPE_LABELS[type]}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>

      <TextField fullWidth name="entityId" value={entityText} onChange={setEntityText}>
        <Label>Entity ID</Label>
        <Input className="font-data" placeholder="Exact ID" maxLength={64} />
      </TextField>
    </div>
  );
}
