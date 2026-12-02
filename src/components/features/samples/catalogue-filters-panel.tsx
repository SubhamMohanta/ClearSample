"use client";

import {
  Button,
  Description,
  Input,
  Label,
  ListBox,
  NumberField,
  Select,
  TextField,
} from "@heroui/react";
import { RotateCcw, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Genre } from "@/hooks/use-samples";
import { MUSICAL_KEYS } from "@/lib/musical-keys";
import { type CatalogueFilters, hasActiveFilters, SORT_OPTIONS, type SortOption } from "./catalogue-query";

const ANY = "__any__";
const SEARCH_DEBOUNCE_MS = 400;

type FiltersPanelProps = {
  filters: CatalogueFilters;
  genres: Genre[] | undefined;
  isGenresError: boolean;
  onChange: (patch: Partial<CatalogueFilters>) => void;
  onReset: () => void;
};

/** "" for an empty or cleared NumberField (React Aria reports NaN), otherwise the number as text. */
function numberToText(value: number | undefined): string {
  return value === undefined || Number.isNaN(value) ? "" : String(value);
}

function textToNumber(value: string): number {
  return value === "" ? Number.NaN : Number(value);
}

/**
 * The catalogue's filters. Every control writes straight to the URL through
 * `onChange`, except search, which waits until typing pauses.
 *
 * Mood has no filter of its own because the API has no mood parameter; the
 * search box already matches moods.
 */
export function CatalogueFiltersPanel({
  filters,
  genres,
  isGenresError,
  onChange,
  onReset,
}: FiltersPanelProps) {
  const [searchText, setSearchText] = useState(filters.q);
  const debouncedSearch = useDebouncedValue(searchText, SEARCH_DEBOUNCE_MS);

  // Apply the search once typing settles. Deliberately keyed on the debounced
  // text only, so other filter changes don't re-send an old search.
  useEffect(() => {
    if (debouncedSearch.trim() !== filters.q) onChange({ q: debouncedSearch.trim() });
  }, [debouncedSearch]);

  // Follow the URL when it changes from outside (Back/Forward, a shared link).
  useEffect(() => {
    if (filters.q !== debouncedSearch.trim()) setSearchText(filters.q);
  }, [filters.q]);

  return (
    <div className="space-y-5">
      <TextField fullWidth name="q" value={searchText} onChange={setSearchText}>
        <Label>Search</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input className="ps-9" placeholder="Title, description or mood" />
        </div>
        <Description>Also matches moods, such as &ldquo;mellow&rdquo;.</Description>
      </TextField>

      <Select
        fullWidth
        value={filters.genre || ANY}
        onChange={(key) => onChange({ genre: key === ANY || key === null ? "" : String(key) })}
        isDisabled={!genres && !isGenresError}
      >
        <Label>Genre</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        {isGenresError ? <Description>Genres couldn&apos;t be loaded.</Description> : null}
        <Select.Popover>
          <ListBox>
            <ListBox.Item id={ANY} textValue="All genres">
              All genres
              <ListBox.ItemIndicator />
            </ListBox.Item>
            {(genres ?? []).map((genre) => (
              <ListBox.Item key={genre.slug} id={genre.slug} textValue={genre.name}>
                {genre.name}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>

      <Select
        fullWidth
        value={filters.key || ANY}
        onChange={(key) => onChange({ key: key === ANY || key === null ? "" : String(key) })}
      >
        <Label>Musical key</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id={ANY} textValue="Any key">
              Any key
              <ListBox.ItemIndicator />
            </ListBox.Item>
            {MUSICAL_KEYS.map((musicalKey) => (
              <ListBox.Item key={musicalKey} id={musicalKey} textValue={musicalKey}>
                {musicalKey}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">BPM</legend>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            aria-label="Minimum BPM"
            minValue={0}
            maxValue={300}
            value={textToNumber(filters.minBpm)}
            onChange={(value) => onChange({ minBpm: numberToText(value) })}
          >
            <NumberField.Group>
              <NumberField.Input placeholder="Min" />
            </NumberField.Group>
          </NumberField>
          <NumberField
            aria-label="Maximum BPM"
            minValue={0}
            maxValue={300}
            value={textToNumber(filters.maxBpm)}
            onChange={(value) => onChange({ maxBpm: numberToText(value) })}
          >
            <NumberField.Group>
              <NumberField.Input placeholder="Max" />
            </NumberField.Group>
          </NumberField>
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Price (₹)</legend>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            aria-label="Minimum price in rupees"
            minValue={0}
            step={1}
            value={textToNumber(filters.minPrice)}
            onChange={(value) => onChange({ minPrice: numberToText(value) })}
          >
            <NumberField.Group>
              <NumberField.Input placeholder="Min" />
            </NumberField.Group>
          </NumberField>
          <NumberField
            aria-label="Maximum price in rupees"
            minValue={0}
            step={1}
            value={textToNumber(filters.maxPrice)}
            onChange={(value) => onChange({ maxPrice: numberToText(value) })}
          >
            <NumberField.Group>
              <NumberField.Input placeholder="Max" />
            </NumberField.Group>
          </NumberField>
        </div>
      </fieldset>

      <Select
        fullWidth
        value={filters.sort}
        onChange={(key) => {
          if (key !== null) onChange({ sort: String(key) as SortOption });
        }}
      >
        <Label>Sort by</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            {SORT_OPTIONS.map((option) => (
              <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
                {option.label}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>

      <Button
        fullWidth
        variant="secondary"
        isDisabled={!hasActiveFilters(filters) && searchText === ""}
        onPress={() => {
          setSearchText("");
          onReset();
        }}
      >
        <RotateCcw aria-hidden="true" className="size-4" />
        Reset filters
      </Button>
    </div>
  );
}
