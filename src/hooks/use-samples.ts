"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiClient, type Serialized } from "@/lib/api-client";
import type { PublicSample } from "@/modules/samples/samples.repository";
import { type CatalogueFilters, toApiQuery } from "@/components/features/samples/catalogue-query";

/** A sample as GET /api/v1/samples returns it (dates arrive as strings). */
export type CatalogueSample = Serialized<PublicSample>;

/**
 * A sample from GET /api/v1/samples/:id. The owner of the sample (and admins)
 * also receive the full-quality file fields; everyone else gets only the
 * public fields, so these extras are optional.
 */
export type SampleDetail = CatalogueSample & {
  audioFileReference?: string | null;
  fileSizeBytes?: number | null;
  audioMimeType?: string | null;
};

export type Genre = { id: string; name: string; slug: string };

export const sampleKeys = {
  all: ["samples"] as const,
  list: (filters: CatalogueFilters) => ["samples", "list", toApiQuery(filters)] as const,
  detail: (id: string) => ["samples", "detail", id] as const,
  genres: ["genres"] as const,
};

/**
 * One page of the public catalogue for the given filters.
 * While the next page loads, the previous one stays on screen
 * (`keepPreviousData`) instead of flashing back to skeletons.
 */
export function useSamples(filters: CatalogueFilters) {
  return useQuery({
    queryKey: sampleKeys.list(filters),
    queryFn: ({ signal }) =>
      apiClient.getPage<CatalogueSample>("/api/v1/samples", { query: toApiQuery(filters), signal }),
    placeholderData: keepPreviousData,
  });
}

/** One sample by id. A 404 means it does not exist or is not published. */
export function useSample(id: string) {
  return useQuery({
    queryKey: sampleKeys.detail(id),
    queryFn: ({ signal }) => apiClient.get<SampleDetail>(`/api/v1/samples/${id}`, { signal }),
  });
}

/** All genres, for the catalogue's genre filter. They rarely change. */
export function useGenres() {
  return useQuery({
    queryKey: sampleKeys.genres,
    queryFn: ({ signal }) => apiClient.get<Genre[]>("/api/v1/genres", { signal }),
    staleTime: 10 * 60_000,
  });
}
