import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTERS,
  filtersFromSearchParams,
  filtersToSearchParams,
  hasActiveFilters,
  toApiQuery,
  validateFilters,
} from "@/components/features/samples/catalogue-query";
import { formatDuration, getPlayableUrl } from "@/lib/audio";
import { formatPrice, fromMinorUnits, toMinorUnits } from "@/lib/money";
import { getPageItems } from "@/lib/sample-labels";

describe("money", () => {
  it("formats stored paise as rupees", () => {
    expect(formatPrice(75_000, "INR")).toBe("₹750");
    expect(formatPrice(75_050, "INR")).toBe("₹750.50");
  });

  it("converts typed rupees to paise and back", () => {
    expect(toMinorUnits(750.5)).toBe(75_050);
    expect(toMinorUnits(0.1 + 0.2)).toBe(30);
    expect(fromMinorUnits(40_000)).toBe(400);
  });
});

describe("catalogue filters", () => {
  it("reads filters from the URL and ignores malformed values", () => {
    const filters = filtersFromSearchParams(
      new URLSearchParams("q=mellow&genre=lo-fi&sort=bogus&page=-3&pageSize=999"),
    );
    expect(filters.q).toBe("mellow");
    expect(filters.genre).toBe("lo-fi");
    expect(filters.sort).toBe("newest");
    expect(filters.page).toBe(1);
    expect(filters.pageSize).toBe(50);
  });

  it("round-trips through the URL and leaves defaults out", () => {
    const filters = { ...EMPTY_FILTERS, key: "D minor", minBpm: "80", page: 2 };
    const params = filtersToSearchParams(filters);
    expect(params.toString()).toBe("key=D+minor&minBpm=80&page=2");
    expect(filtersFromSearchParams(params)).toEqual(filters);
  });

  it("maps to the API's parameter names and sends prices in paise", () => {
    const query = toApiQuery({ ...EMPTY_FILTERS, q: " drums ", minPrice: "100", maxPrice: "750", minBpm: "90" });
    expect(query).toMatchObject({
      q: "drums",
      minPrice: 10_000,
      maxPrice: 75_000,
      minBpm: 90,
      sort: "newest",
      page: 1,
      pageSize: 12,
    });
    expect(query).not.toHaveProperty("limit");
  });

  it("drops inverted ranges instead of sending them", () => {
    const filters = { ...EMPTY_FILTERS, minBpm: "140", maxBpm: "90" };
    expect(validateFilters(filters)).toEqual(["Min BPM can't be higher than max BPM."]);
    expect(toApiQuery(filters).minBpm).toBeUndefined();
    expect(toApiQuery(filters).maxBpm).toBeUndefined();
  });

  it("knows when filters are active", () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, sort: "price_asc" })).toBe(true);
  });
});

describe("getPageItems", () => {
  it("lists every page when there are few", () => {
    expect(getPageItems(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it("collapses long ranges around the current page", () => {
    expect(getPageItems(6, 12)).toEqual([1, "ellipsis", 5, 6, 7, "ellipsis", 12]);
    expect(getPageItems(1, 12)).toEqual([1, 2, "ellipsis", 12]);
  });
});

describe("getPlayableUrl", () => {
  it("accepts real URLs and site paths", () => {
    expect(getPlayableUrl("https://cdn.example.com/a.mp3")).toBe("https://cdn.example.com/a.mp3");
    expect(getPlayableUrl("/media/a.mp3")).toBe("/media/a.mp3");
  });

  it("refuses storage references and unsafe schemes, so nothing fakes playback", () => {
    expect(getPlayableUrl("samples/abc/preview.mp3")).toBeNull();
    expect(getPlayableUrl("s3://bucket/a.mp3")).toBeNull();
    expect(getPlayableUrl("javascript:alert(1)")).toBeNull();
    expect(getPlayableUrl("//evil.example/a.mp3")).toBeNull();
    expect(getPlayableUrl(null)).toBeNull();
  });

  it("formats durations", () => {
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(null)).toBe("–:––");
  });
});
