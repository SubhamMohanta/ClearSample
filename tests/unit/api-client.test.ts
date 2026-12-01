import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, buildUrl, getErrorMessage } from "@/lib/api-client";

/** Makes the global fetch answer with one JSON body. */
function mockFetchJson(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buildUrl", () => {
  it("leaves out empty values and encodes the rest", () => {
    expect(
      buildUrl("/api/v1/samples", { q: "rhodes loop", genre: "", minBpm: 80, key: undefined }),
    ).toBe("/api/v1/samples?q=rhodes+loop&minBpm=80");
  });

  it("returns the path unchanged without a query", () => {
    expect(buildUrl("/api/v1/genres")).toBe("/api/v1/genres");
    expect(buildUrl("/api/v1/genres", { q: null })).toBe("/api/v1/genres");
  });
});

describe("apiClient", () => {
  it("unwraps the data of a success envelope", async () => {
    const fetchMock = mockFetchJson(200, { success: true, data: { user: null } });

    await expect(apiClient.get("/api/v1/auth/session")).resolves.toEqual({ user: null });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/session",
      expect.objectContaining({ method: "GET", credentials: "same-origin" }),
    );
  });

  it("sends JSON bodies with the right content type", async () => {
    const fetchMock = mockFetchJson(201, { success: true, data: { id: "1" } });

    await apiClient.post("/api/v1/offers", { amountMinor: 100 });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"amountMinor":100}');
    expect(init.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("returns items and pagination meta for list endpoints", async () => {
    const meta = { page: 1, pageSize: 20, total: 1, totalPages: 1 };
    mockFetchJson(200, { success: true, data: [{ id: "a" }], meta });

    await expect(apiClient.getPage("/api/v1/samples")).resolves.toEqual({
      items: [{ id: "a" }],
      meta,
    });
  });

  it("turns a failure envelope into an ApiError with field errors", async () => {
    mockFetchJson(400, {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "The request data is invalid.",
        details: [{ field: "email", message: "Invalid email address" }],
      },
    });

    const error = await apiClient.post("/api/v1/auth/register", {}).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: "VALIDATION_ERROR", isClientError: true });
    expect((error as ApiError).fieldErrors).toEqual({ email: "Invalid email address" });
  });

  it("reports a network failure as NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(apiClient.get("/api/v1/health")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });

  it("reports a non-JSON error page as INVALID_RESPONSE", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));

    await expect(apiClient.get("/api/v1/health")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_RESPONSE",
    });
  });
});

describe("getErrorMessage", () => {
  it("uses the API message for API errors and a generic one otherwise", () => {
    expect(getErrorMessage(new ApiError(409, "CONFLICT", "Already verified."))).toBe(
      "Already verified.",
    );
    expect(getErrorMessage(new Error("internal detail"))).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
