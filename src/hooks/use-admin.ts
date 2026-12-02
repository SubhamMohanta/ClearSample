"use client";

import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Prisma } from "@/generated/prisma/client";
import type { AccountStatus, Role, VerificationReviewStatus } from "@/generated/prisma/enums";
import { apiClient, type Serialized } from "@/lib/api-client";
import type { auditLogSelect } from "@/modules/audit/audit.repository";
import type { PublicUser } from "@/modules/users/users.repository";
import type { adminVerificationSelect } from "@/modules/verification/verification.repository";

/*
 * Admin workspace data. Every endpoint below requires an ADMIN session.
 *
 *   GET   /admin/verifications?status&page&pageSize   oldest first (the review queue)
 *   PATCH /admin/verifications/:id                    { decision: APPROVED|REJECTED, reviewNotes? }
 *   GET   /admin/users?q&role&status&page&pageSize     q matches name or email
 *   PATCH /admin/users/:id/status                     { accountStatus: ACTIVE|SUSPENDED, reason? }
 *   GET   /admin/audit-logs?action&entityType&entityId&actorId&page&pageSize   newest first
 *
 * The API cannot change roles, and refuses (409) when an admin changes their
 * own status. Audit entries name the actor by id, name and role (no email).
 */

export type AdminVerification = Serialized<
  Prisma.RightsVerificationGetPayload<{ select: typeof adminVerificationSelect }>
>;
export type AdminUser = Serialized<PublicUser>;
export type AuditLogEntry = Serialized<Prisma.AuditLogGetPayload<{ select: typeof auditLogSelect }>>;

export type VerificationQueueFilters = { status?: VerificationReviewStatus; page: number; pageSize: number };
export type UserFilters = { q?: string; role?: Role; status?: AccountStatus; page: number; pageSize: number };
export type AuditLogFilters = {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  page: number;
  pageSize: number;
};

export type VerificationDecision = {
  id: string;
  decision: "APPROVED" | "REJECTED";
  reviewNotes: string;
};

export type AccountStatusChange = { id: string; accountStatus: AccountStatus; reason?: string };

export const adminKeys = {
  all: ["admin"] as const,
  verifications: (filters: VerificationQueueFilters) => ["admin", "verifications", filters] as const,
  users: (filters: UserFilters) => ["admin", "users", filters] as const,
  userCount: (role: Role | "ALL") => ["admin", "users", "count", role] as const,
  auditLogs: (filters: AuditLogFilters) => ["admin", "audit-logs", filters] as const,
};

export function useAdminVerifications(filters: VerificationQueueFilters) {
  return useQuery({
    queryKey: adminKeys.verifications(filters),
    queryFn: ({ signal }) =>
      apiClient.getPage<AdminVerification>("/api/v1/admin/verifications", { query: filters, signal }),
    placeholderData: keepPreviousData,
  });
}

export function useAdminUsers(filters: UserFilters) {
  return useQuery({
    queryKey: adminKeys.users(filters),
    queryFn: ({ signal }) => apiClient.getPage<AdminUser>("/api/v1/admin/users", { query: filters, signal }),
    placeholderData: keepPreviousData,
  });
}

const COUNTED_ROLES = ["ALL", "PRODUCER", "RIGHTS_HOLDER", "ADMIN"] as const;

/**
 * The number of accounts in total and per role. Each count is a one-row page
 * whose `meta.total` is the number we want (the API has no stats endpoint).
 */
export function useAdminUserCounts() {
  const results = useQueries({
    queries: COUNTED_ROLES.map((role) => ({
      queryKey: adminKeys.userCount(role),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        apiClient
          .getPage<AdminUser>("/api/v1/admin/users", {
            query: { role: role === "ALL" ? undefined : role, page: 1, pageSize: 1 },
            signal,
          })
          .then((page) => page.meta.total),
    })),
  });

  const counts = Object.fromEntries(COUNTED_ROLES.map((role, index) => [role, results[index]?.data])) as Record<
    (typeof COUNTED_ROLES)[number],
    number | undefined
  >;
  return {
    counts,
    isError: results.some((result) => result.isError),
    error: results.find((result) => result.error)?.error ?? null,
    refetch: () => Promise.all(results.map((result) => result.refetch())),
  };
}

export function useAuditLogs(filters: AuditLogFilters) {
  return useQuery({
    queryKey: adminKeys.auditLogs(filters),
    queryFn: ({ signal }) => apiClient.getPage<AuditLogEntry>("/api/v1/admin/audit-logs", { query: filters, signal }),
    placeholderData: keepPreviousData,
  });
}

/**
 * Approve or reject a verification submission. The decision changes the
 * rights holder's badge everywhere, so besides the admin lists (queue, counts,
 * audit log) it refreshes catalogue samples, licensing requests, profiles and
 * the rights holder's own verification view.
 */
export function useReviewVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: VerificationDecision) =>
      apiClient.patch<AdminVerification>(`/api/v1/admin/verifications/${id}`, body),
    onSettled: () =>
      Promise.all(
        [adminKeys.all, ["samples"], ["licensing-requests"], ["profile"], ["verification"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Suspend or reactivate an account. Refreshes the user lists, counts and the audit log. */
export function useSetAccountStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: AccountStatusChange) =>
      apiClient.patch<AdminUser>(`/api/v1/admin/users/${id}/status`, body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}
