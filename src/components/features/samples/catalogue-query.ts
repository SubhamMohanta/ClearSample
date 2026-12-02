import type { QueryParams } from "@/lib/api-client";
import { toMinorUnits } from "@/lib/money";

/*
 * The catalogue's filters live in the page URL (/samples?genre=lo-fi&minBpm=80),
 * so a filtered view can be bookmarked, shared and navigated with Back.
 *
 * This file converts between three forms:
 *   URL search params  <->  CatalogueFilters (what the UI edits)  ->  API query
 *
 * Mapping to GET /api/v1/samples (verified against samples.schemas.ts):
 *   q         -> q          searches title, description AND mood
 *   genre     -> genre      genre slug
 *   key       -> key        exact musical key, case-insensitive
 *   minBpm    -> minBpm     whole numbers
 *   maxBpm    -> maxBpm
 *   minPrice  -> minPrice   the URL holds rupees; the API wants paise (x100)
 *   maxPrice  -> maxPrice
 *   sort      -> sort
 *   page      -> page
 *   pageSize  -> pageSize   (the API calls it pageSize, not limit; max 50)
 * There is no separate mood parameter in the API.
 */

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "bpm_asc", label: "BPM: slow to fast" },
  { value: "bpm_desc", label: "BPM: fast to slow" },
  { value: "title", label: "Title A–Z" },
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number]["value"];

export const DEFAULT_SORT: SortOption = "newest";
export const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 50;

export type CatalogueFilters = {
  q: string;
  genre: string;
  key: string;
  minBpm: string;
  maxBpm: string;
  /** Rupees, as typed. */
  minPrice: string;
  maxPrice: string;
  sort: SortOption;
  page: number;
  pageSize: number;
};

export const EMPTY_FILTERS: CatalogueFilters = {
  q: "",
  genre: "",
  key: "",
  minBpm: "",
  maxBpm: "",
  minPrice: "",
  maxPrice: "",
  sort: DEFAULT_SORT,
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

const TEXT_KEYS = ["q", "genre", "key", "minBpm", "maxBpm", "minPrice", "maxPrice"] as const;

function isSortOption(value: string | null): value is SortOption {
  return SORT_OPTIONS.some((option) => option.value === value);
}

function positiveInt(value: string | null, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, max) : fallback;
}

/** Reads the filters from the URL, ignoring anything malformed. */
export function filtersFromSearchParams(params: URLSearchParams): CatalogueFilters {
  const filters: CatalogueFilters = { ...EMPTY_FILTERS };
  for (const name of TEXT_KEYS) filters[name] = params.get(name)?.trim() ?? "";
  const sort = params.get("sort");
  filters.sort = isSortOption(sort) ? sort : DEFAULT_SORT;
  filters.page = positiveInt(params.get("page"), 1);
  filters.pageSize = positiveInt(params.get("pageSize"), DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  return filters;
}

/** Writes the filters to a query string, leaving out defaults so URLs stay short. */
export function filtersToSearchParams(filters: CatalogueFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const name of TEXT_KEYS) {
    const value = filters[name].trim();
    if (value) params.set(name, value);
  }
  if (filters.sort !== DEFAULT_SORT) params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));
  if (filters.pageSize !== DEFAULT_PAGE_SIZE) params.set("pageSize", String(filters.pageSize));
  return params;
}

/** A whole, non-negative number, or undefined when the field is empty or invalid. */
function wholeNumber(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : undefined;
}

/** Problems the user should fix before the filters can be applied. */
export function validateFilters(filters: CatalogueFilters): string[] {
  const problems: string[] = [];
  const minBpm = wholeNumber(filters.minBpm);
  const maxBpm = wholeNumber(filters.maxBpm);
  const minPrice = wholeNumber(filters.minPrice);
  const maxPrice = wholeNumber(filters.maxPrice);
  if (minBpm !== undefined && maxBpm !== undefined && minBpm > maxBpm) {
    problems.push("Min BPM can't be higher than max BPM.");
  }
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    problems.push("Min price can't be higher than max price.");
  }
  return problems;
}

/** Builds the GET /api/v1/samples query. Invalid ranges are dropped, not sent. */
export function toApiQuery(filters: CatalogueFilters): QueryParams {
  const rangesValid = validateFilters(filters).length === 0;
  const minPrice = wholeNumber(filters.minPrice);
  const maxPrice = wholeNumber(filters.maxPrice);

  return {
    q: filters.q.trim() || undefined,
    genre: filters.genre || undefined,
    key: filters.key || undefined,
    minBpm: rangesValid ? wholeNumber(filters.minBpm) : undefined,
    maxBpm: rangesValid ? wholeNumber(filters.maxBpm) : undefined,
    minPrice: rangesValid && minPrice !== undefined ? toMinorUnits(minPrice) : undefined,
    maxPrice: rangesValid && maxPrice !== undefined ? toMinorUnits(maxPrice) : undefined,
    sort: filters.sort,
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

/** True when any filter differs from the defaults (used to offer "Reset filters"). */
export function hasActiveFilters(filters: CatalogueFilters): boolean {
  return TEXT_KEYS.some((name) => filters[name].trim() !== "") || filters.sort !== DEFAULT_SORT;
}
