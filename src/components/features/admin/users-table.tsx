"use client";

import {
  Alert,
  AlertDialog,
  Button,
  Description,
  FieldError,
  Input,
  Label,
  ListBox,
  Select,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { History, RotateCcw, Search } from "lucide-react";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { formatDateTime } from "@/components/features/licensing/offer-thread";
import { CataloguePagination } from "@/components/features/samples/catalogue-pagination";
import { ColumnHeader, TableRegion } from "@/components/features/workspace/workspace-ui";
import { EmptyPanel, QueryView } from "@/components/ui/query-view";
import { ROLE_LABELS, RoleBadge } from "@/components/ui/role-badge";
import { AccountStatusBadge } from "@/components/ui/status-badge";
import type { AccountStatus, Role } from "@/generated/prisma/enums";
import { type AdminUser, useAdminUsers, useSetAccountStatus } from "@/hooks/use-admin";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getErrorMessage } from "@/lib/api-client";
import {
  accountStatusControl,
  buildFilterHref,
  parseUserParams,
  statusReasonSchema,
  type UserListParams,
} from "./admin-schemas";

const ANY = "__any__";
const SEARCH_DEBOUNCE_MS = 400;

type StatusChangeTarget = { user: AdminUser; next: AccountStatus };

/**
 * Every account, searchable by name or email and filterable by role and
 * status; filters and page live in the URL. The only account change the API
 * offers is suspend/reactivate (roles can't be changed), and never on the
 * admin's own account.
 */
export function UsersTable({ currentUserId }: { currentUserId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = parseUserParams(searchParams);

  const users = useAdminUsers({
    q: params.q || undefined,
    role: params.role,
    status: params.status,
    page: params.page,
    pageSize: 20,
  });
  const setStatus = useSetAccountStatus();

  const [target, setTarget] = useState<StatusChangeTarget | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  const navigate = (patch: Partial<UserListParams>) => {
    const next = { ...params, page: 1, ...patch };
    router.replace(buildFilterHref(pathname, { q: next.q, role: next.role, status: next.status, page: next.page }), {
      scroll: false,
    });
  };

  const hasFilters = Boolean(params.q || params.role || params.status);

  const confirmChange = async (reason: string | undefined) => {
    if (!target) return;
    const { user, next } = target;
    setError(null);
    try {
      await setStatus.mutateAsync({ id: user.id, accountStatus: next, reason });
      const message =
        next === "SUSPENDED"
          ? `${user.name}'s account is suspended. They are signed out on their next request.`
          : `${user.name}'s account is active again.`;
      setAnnouncement(message);
      toast.success(message);
    } catch (caught) {
      setAnnouncement("");
      setError(getErrorMessage(caught));
    } finally {
      setTarget(null);
    }
  };

  return (
    <>
      <UserFilters params={params} onChange={navigate} />
      {hasFilters ? (
        <div className="mb-6">
          <Button size="sm" variant="ghost" onPress={() => router.replace(pathname, { scroll: false })}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Clear filters
          </Button>
        </div>
      ) : null}

      <div role="status" aria-live="polite" className="empty:hidden mb-6">
        {announcement ? <p className="border-2 border-ink bg-default px-4 py-3 text-sm">{announcement}</p> : null}
      </div>
      {error ? (
        <div className="mb-6">
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      ) : null}

      <QueryView
        query={users}
        loadingLabel="LOADING USERS..."
        errorTitle="Couldn't load users"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyPanel title={hasFilters ? "No users match these filters" : "No users yet"}>
            {hasFilters ? <p>Try a different search, role or status.</p> : null}
          </EmptyPanel>
        }
      >
        {(data) => (
          <div className="space-y-6">
            <TableRegion label="Users">
              <table className="w-full min-w-[56rem] border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-ink bg-default">
                    <ColumnHeader>Name</ColumnHeader>
                    <ColumnHeader>Email</ColumnHeader>
                    <ColumnHeader>Role</ColumnHeader>
                    <ColumnHeader>Status</ColumnHeader>
                    <ColumnHeader>Created</ColumnHeader>
                    <ColumnHeader>Actions</ColumnHeader>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((user) => (
                    <UserRow
                      key={user.id}
                      user={user}
                      currentUserId={currentUserId}
                      isBusy={setStatus.isPending}
                      onChangeStatus={(next) => {
                        setError(null);
                        setTarget({ user, next });
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </TableRegion>
            <CataloguePagination meta={data.meta} onPageChange={(page) => navigate({ ...params, page })} />
          </div>
        )}
      </QueryView>

      <StatusDialog
        target={target}
        isSubmitting={setStatus.isPending}
        onClose={() => setTarget(null)}
        onConfirm={confirmChange}
      />
    </>
  );
}

function UserRow({
  user,
  currentUserId,
  isBusy,
  onChangeStatus,
}: {
  user: AdminUser;
  currentUserId: string;
  isBusy: boolean;
  onChangeStatus: (next: AccountStatus) => void;
}) {
  const control = accountStatusControl(user, currentUserId);
  const reasonId = `status-reason-${user.id}`;

  return (
    <tr className="border-b-2 border-ink align-top last:border-b-0">
      <td className="px-3 py-3 font-semibold">
        {user.name}
        {control.allowed ? null : <span className="ms-2 caps text-muted">(you)</span>}
      </td>
      <td className="px-3 py-3 font-data text-xs break-all">{user.email}</td>
      <td className="px-3 py-3 whitespace-nowrap">
        <RoleBadge role={user.role} size="sm" />
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        <AccountStatusBadge status={user.accountStatus} size="sm" />
      </td>
      <td className="px-3 py-3 font-data text-xs whitespace-nowrap text-muted">
        <time dateTime={user.createdAt}>{formatDateTime(user.createdAt)}</time>
      </td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={control.next === "SUSPENDED" ? "danger-soft" : "secondary"}
            isDisabled={!control.allowed || isBusy}
            aria-describedby={control.allowed ? undefined : reasonId}
            aria-label={`${control.label} ${user.name}`}
            onPress={() => onChangeStatus(control.next)}
          >
            {control.label}
          </Button>
          <NextLink
            href={`/admin/audit-logs?actorId=${user.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold underline-offset-4 hover:underline focus-visible:underline"
          >
            <History aria-hidden="true" className="size-3.5" />
            Activity
            <span className="sr-only"> of {user.name}</span>
          </NextLink>
        </div>
        {control.allowed ? null : (
          <p id={reasonId} className="mt-1 max-w-56 text-xs text-muted">
            {control.reason}
          </p>
        )}
      </td>
    </tr>
  );
}

function UserFilters({ params, onChange }: { params: UserListParams; onChange: (patch: Partial<UserListParams>) => void }) {
  const [searchText, setSearchText] = useState(params.q);
  const debounced = useDebouncedValue(searchText, SEARCH_DEBOUNCE_MS);

  // Apply the search once typing settles (keyed on the debounced text only).
  useEffect(() => {
    if (debounced.trim() !== params.q) onChange({ q: debounced.trim() });
  }, [debounced]);

  // Follow the URL when it changes from outside (Back/Forward, Clear filters).
  useEffect(() => {
    if (params.q !== debounced.trim()) setSearchText(params.q);
  }, [params.q]);

  return (
    <div className="mb-4 grid gap-4 border-2 border-ink p-4 md:grid-cols-[2fr_1fr_1fr]">
      <TextField fullWidth name="q" value={searchText} onChange={setSearchText}>
        <Label>Search</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input className="ps-9" placeholder="Name or email" maxLength={100} />
        </div>
      </TextField>

      <Select
        fullWidth
        value={params.role ?? ANY}
        onChange={(key) => onChange({ role: key === ANY || key === null ? undefined : (String(key) as Role) })}
      >
        <Label>Role</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id={ANY} textValue="All roles">
              All roles
              <ListBox.ItemIndicator />
            </ListBox.Item>
            {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
              <ListBox.Item key={role} id={role} textValue={ROLE_LABELS[role]}>
                {ROLE_LABELS[role]}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>

      <Select
        fullWidth
        value={params.status ?? ANY}
        onChange={(key) =>
          onChange({ status: key === ANY || key === null ? undefined : (String(key) as AccountStatus) })
        }
      >
        <Label>Status</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id={ANY} textValue="Any status">
              Any status
              <ListBox.ItemIndicator />
            </ListBox.Item>
            <ListBox.Item id="ACTIVE" textValue="Active">
              Active
              <ListBox.ItemIndicator />
            </ListBox.Item>
            <ListBox.Item id="SUSPENDED" textValue="Suspended">
              Suspended
              <ListBox.ItemIndicator />
            </ListBox.Item>
          </ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}

function StatusDialog({
  target,
  isSubmitting,
  onClose,
  onConfirm,
}: {
  target: StatusChangeTarget | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (reason: string | undefined) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const check = statusReasonSchema.safeParse(reason);
  const reasonError = check.success ? null : check.error.issues[0]?.message;
  const isSuspend = target?.next === "SUSPENDED";

  const close = () => {
    setReason("");
    onClose();
  };

  return (
    <AlertDialog.Backdrop
      isOpen={target !== null}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) close();
      }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-[460px]">
          <AlertDialog.Header>
            <AlertDialog.Icon status={isSuspend ? "danger" : "accent"} />
            <AlertDialog.Heading>
              {isSuspend ? `Suspend ${target?.user.name}?` : `Reactivate ${target?.user.name}?`}
            </AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="space-y-4">
            <p className="text-sm">
              {isSuspend
                ? "They are signed out on their next request and can't sign in until an admin reactivates the account. Their samples, requests and licenses stay on record."
                : "They can sign in and use their workspace again."}
            </p>
            {target ? (
              <p className="font-data text-xs break-all text-muted">
                {target.user.email} · {ROLE_LABELS[target.user.role]}
              </p>
            ) : null}
            <TextField
              fullWidth
              name="reason"
              value={reason}
              onChange={setReason}
              isInvalid={Boolean(reasonError)}
              validationBehavior="aria"
            >
              <Label>Reason (optional)</Label>
              <TextArea rows={3} />
              <Description>Kept in the audit log with the change.</Description>
              <FieldError>{reasonError}</FieldError>
            </TextField>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button slot="close" variant="secondary" isDisabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              variant={isSuspend ? "danger" : "primary"}
              isPending={isSubmitting}
              isDisabled={Boolean(reasonError)}
              onPress={() => {
                const trimmed = reason.trim();
                setReason("");
                void onConfirm(trimmed ? trimmed : undefined);
              }}
            >
              {isSuspend ? "Suspend account" : "Reactivate account"}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
