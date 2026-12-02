"use client";

import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Prisma } from "@/generated/prisma/client";
import type { LicensingRequestStatus } from "@/generated/prisma/enums";
import { apiClient, type Serialized } from "@/lib/api-client";
import type { LicensingRequestView, offerSelect } from "@/modules/licensing/licensing.repository";

/*
 * Licensing requests, offers and licenses.
 *
 * API facts these hooks rely on (see src/app/api/v1/licensing-requests and
 * src/modules/licensing):
 *   - GET  /licensing-requests?status&page&pageSize  only the caller's own requests
 *   - GET  /licensing-requests/:id                   includes `license` once approved
 *   - GET  /licensing-requests/:id/offers            oldest first
 *   - PATCH /licensing-requests/:id/status           { status, reason? }
 *   - POST /offers                                   { licensingRequestId, amountMinor, terms }
 * There is no separate licenses endpoint: a license is part of its APPROVED request.
 */

export type LicensingRequest = Serialized<LicensingRequestView>;
export type LicensingRequestDetail = LicensingRequest & { legalNotice: string };
export type Offer = Serialized<Prisma.OfferGetPayload<{ select: typeof offerSelect }>>;

export type StatusChange = {
  status: "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "CANCELLED";
  reason?: string;
};

export type NewOffer = { amountMinor: number; terms: string };

export const licensingKeys = {
  all: ["licensing-requests"] as const,
  list: (params: { status?: LicensingRequestStatus; page: number; pageSize: number }) =>
    ["licensing-requests", "list", params] as const,
  count: (status: LicensingRequestStatus | "ALL") => ["licensing-requests", "count", status] as const,
  detail: (id: string) => ["licensing-requests", "detail", id] as const,
  offers: (id: string) => ["licensing-requests", "offers", id] as const,
};

/** One page of the caller's licensing requests, optionally filtered by status. */
export function useLicensingRequests(params: { status?: LicensingRequestStatus; page?: number; pageSize?: number }) {
  const normalized = { status: params.status, page: params.page ?? 1, pageSize: params.pageSize ?? 20 };
  return useQuery({
    queryKey: licensingKeys.list(normalized),
    queryFn: ({ signal }) =>
      apiClient.getPage<LicensingRequest>("/api/v1/licensing-requests", { query: normalized, signal }),
    placeholderData: keepPreviousData,
  });
}

/**
 * How many of the caller's requests are in each status. Each count is a
 * one-row page whose `meta.total` is the number we want.
 */
export function useLicensingRequestCounts(statuses: (LicensingRequestStatus | "ALL")[]) {
  const results = useQueries({
    queries: statuses.map((status) => ({
      queryKey: licensingKeys.count(status),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        apiClient
          .getPage<LicensingRequest>("/api/v1/licensing-requests", {
            query: { status: status === "ALL" ? undefined : status, page: 1, pageSize: 1 },
            signal,
          })
          .then((page) => page.meta.total),
    })),
  });

  const counts = Object.fromEntries(statuses.map((status, index) => [status, results[index]?.data])) as Record<
    LicensingRequestStatus | "ALL",
    number | undefined
  >;
  return {
    counts,
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    error: results.find((result) => result.error)?.error ?? null,
    refetch: () => Promise.all(results.map((result) => result.refetch())),
  };
}

export function useLicensingRequest(id: string) {
  return useQuery({
    queryKey: licensingKeys.detail(id),
    queryFn: ({ signal }) => apiClient.get<LicensingRequestDetail>(`/api/v1/licensing-requests/${id}`, { signal }),
  });
}

export function useOffers(id: string) {
  return useQuery({
    queryKey: licensingKeys.offers(id),
    queryFn: ({ signal }) => apiClient.get<Offer[]>(`/api/v1/licensing-requests/${id}/offers`, { signal }),
  });
}

/** Approved requests, each carrying its license record. */
export function useApprovedLicenses(page = 1) {
  return useLicensingRequests({ status: "APPROVED", page, pageSize: 20 });
}

/**
 * Every successful change refreshes every licensing query (lists, counts,
 * detail, offers), so KPI cards and lists never show a stale status.
 */
function useInvalidateLicensing() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: licensingKeys.all });
}

export function useChangeRequestStatus(id: string) {
  const invalidate = useInvalidateLicensing();
  return useMutation({
    mutationFn: (change: StatusChange) =>
      apiClient.patch<LicensingRequestDetail>(`/api/v1/licensing-requests/${id}/status`, change),
    onSettled: invalidate,
  });
}

export function useCreateOffer(id: string) {
  const invalidate = useInvalidateLicensing();
  return useMutation({
    mutationFn: (offer: NewOffer) =>
      apiClient.post<Offer>("/api/v1/offers", { licensingRequestId: id, ...offer }),
    onSettled: invalidate,
  });
}
