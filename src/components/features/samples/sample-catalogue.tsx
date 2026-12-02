"use client";

import { Alert, Button } from "@heroui/react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { useGenres, useSamples } from "@/hooks/use-samples";
import { getErrorMessage } from "@/lib/api-client";
import { CatalogueFiltersPanel } from "./catalogue-filters-panel";
import { CataloguePagination } from "./catalogue-pagination";
import {
  type CatalogueFilters,
  EMPTY_FILTERS,
  filtersFromSearchParams,
  filtersToSearchParams,
  hasActiveFilters,
  validateFilters,
} from "./catalogue-query";
import { SampleCard, SampleCardSkeleton } from "./sample-card";

/**
 * The public sample catalogue: filters on the left (collapsible on phones),
 * results on the right. All filter state lives in the URL.
 */
export function SampleCatalogue() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(searchKey)), [searchKey]);

  const [areFiltersOpen, setFiltersOpen] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  const samples = useSamples(filters);
  const genres = useGenres();
  const problems = validateFilters(filters);

  const navigate = (next: CatalogueFilters, mode: "push" | "replace") => {
    const query = filtersToSearchParams(next).toString();
    const url = query ? `${pathname}?${query}` : pathname;
    if (mode === "push") router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  };

  // Any filter change starts again from page 1.
  const updateFilters = (patch: Partial<CatalogueFilters>) =>
    navigate({ ...filters, ...patch, page: 1 }, "replace");

  const resetFilters = () => navigate({ ...EMPTY_FILTERS, pageSize: filters.pageSize }, "replace");

  const goToPage = (page: number) => {
    navigate({ ...filters, page }, "push");
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  const activeCount = (["q", "genre", "key", "minBpm", "maxBpm", "minPrice", "maxPrice"] as const).filter(
    (name) => filters[name] !== "",
  ).length;

  return (
    <div className="grid lg:grid-cols-[20rem_1fr]">
      <aside
        aria-label="Filters"
        className="border-b-2 border-ink lg:border-e-2 lg:border-b-0"
      >
        <button
          type="button"
          aria-expanded={areFiltersOpen}
          aria-controls="catalogue-filters"
          onClick={() => setFiltersOpen((open) => !open)}
          className="flex w-full items-center justify-between px-5 py-4 caps outline-none focus-visible:bg-default lg:hidden"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            Filters{activeCount > 0 ? ` (${activeCount})` : ""}
          </span>
          <span className="font-data text-xs text-muted">{areFiltersOpen ? "Hide" : "Show"}</span>
        </button>
        <div
          id="catalogue-filters"
          className={`${areFiltersOpen ? "block" : "hidden"} border-t-2 border-ink p-5 lg:block lg:border-t-0 lg:p-6`}
        >
          <CatalogueFiltersPanel
            filters={filters}
            genres={genres.data}
            isGenresError={genres.isError}
            onChange={updateFilters}
            onReset={resetFilters}
          />
        </div>
      </aside>

      <section aria-labelledby="catalogue-title" className="min-w-0 p-5 sm:p-8">
        <div ref={resultsRef} className="scroll-mt-24" />
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <h1 id="catalogue-title" className="text-display text-[clamp(3rem,7vw,5.5rem)]">
            Catalogue.
          </h1>
          <p className="font-data text-sm text-muted" aria-live="polite">
            {samples.data
              ? `${samples.data.meta.total} sample${samples.data.meta.total === 1 ? "" : "s"}`
              : ""}
            {samples.isFetching && samples.data ? " · updating…" : ""}
          </p>
        </header>

        {problems.length > 0 ? (
          <Alert status="warning" className="mb-6">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Some filters are ignored</Alert.Title>
              <Alert.Description>{problems.join(" ")}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <CatalogueResults
          samples={samples}
          filters={filters}
          onReset={resetFilters}
          onFirstPage={() => goToPage(1)}
        />

        {samples.data ? (
          <div className="mt-8">
            <CataloguePagination meta={samples.data.meta} onPageChange={goToPage} />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function CatalogueResults({
  samples,
  filters,
  onReset,
  onFirstPage,
}: {
  samples: ReturnType<typeof useSamples>;
  filters: CatalogueFilters;
  onReset: () => void;
  onFirstPage: () => void;
}) {
  // First load: skeletons.
  if (samples.isPending) {
    return (
      <div className="space-y-5">
        <BrutalistLoader variant="inline" size="sm" label="SYNCING CATALOGUE..." />
        {/* Skeletons hold the grid's shape so nothing jumps when results arrive. */}
        <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <SampleCardSkeleton key={index} />
          ))}
        </div>
      </div>
    );
  }

  // Failed with nothing to show: error with retry.
  if (samples.isError && !samples.data) {
    return (
      <div role="alert" className="space-y-4 border-2 border-ink p-6">
        <p className="caps">Couldn&apos;t load the catalogue</p>
        <p className="text-sm text-muted">{getErrorMessage(samples.error)}</p>
        <Button onPress={() => void samples.refetch()}>
          <RotateCcw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </div>
    );
  }

  const page = samples.data;
  if (!page) return null;

  if (page.items.length === 0) {
    const isPastLastPage = filters.page > 1 && page.meta.total > 0;
    return (
      <div className="space-y-4 border-2 border-dashed border-ink p-6">
        <p className="caps">
          {isPastLastPage
            ? "This page is empty"
            : hasActiveFilters(filters)
              ? "No samples match these filters"
              : "No samples published yet"}
        </p>
        <p className="text-sm text-muted">
          {isPastLastPage
            ? "There are fewer results than this page number."
            : hasActiveFilters(filters)
              ? "Try a wider BPM or price range, another key, or fewer filters."
              : "Rights holders haven't published any samples yet. Check back soon."}
        </p>
        {isPastLastPage ? (
          <Button variant="secondary" onPress={onFirstPage}>
            Go to page 1
          </Button>
        ) : hasActiveFilters(filters) ? (
          <Button variant="secondary" onPress={onReset}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Reset filters
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {samples.isError ? (
        <Alert status="danger" className="mb-6">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>
              Couldn&apos;t refresh the results; showing the last ones loaded.{" "}
              <button type="button" className="underline underline-offset-4" onClick={() => void samples.refetch()}>
                Try again
              </button>
            </Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
      <ul
        aria-busy={samples.isFetching}
        className={`grid gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${samples.isFetching ? "opacity-60" : ""}`}
      >
        {page.items.map((sample) => (
          <li key={sample.id}>
            <SampleCard sample={sample} />
          </li>
        ))}
      </ul>
    </>
  );
}
