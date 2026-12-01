import { describe, expect, it } from "vitest";
import {
  DEFAULT_AUTHENTICATED_ROUTE,
  DEFAULT_LOGOUT_FROM_PROTECTED_ROUTE,
  getSafeCallbackUrl,
  isProtectedPath,
  withCallbackUrl,
} from "@/lib/redirect";

describe("getSafeCallbackUrl", () => {
  it("accepts paths on this site, keeping query strings and fragments", () => {
    expect(getSafeCallbackUrl("/samples")).toBe("/samples");
    expect(getSafeCallbackUrl("/samples/123?bpm=90")).toBe("/samples/123?bpm=90");
    expect(getSafeCallbackUrl("/samples?genre=lo-fi&minBpm=80&page=2")).toBe(
      "/samples?genre=lo-fi&minBpm=80&page=2",
    );
    expect(getSafeCallbackUrl("/producer")).toBe("/producer");
    expect(getSafeCallbackUrl("/samples/123#licensing")).toBe("/samples/123#licensing");
    expect(getSafeCallbackUrl("/samples?genre=jazz")).toBe("/samples?genre=jazz");
    expect(getSafeCallbackUrl("/samples?bpm=90#top")).toBe("/samples?bpm=90#top");
  });

  it("accepts the landing page and its sections", () => {
    expect(getSafeCallbackUrl("/")).toBe("/");
    expect(getSafeCallbackUrl("/#how-it-works")).toBe("/#how-it-works");
    expect(getSafeCallbackUrl("/?ref=footer#roles")).toBe("/?ref=footer#roles");
  });

  it("rejects open-redirect attempts", () => {
    expect(getSafeCallbackUrl("https://evil.com")).toBeNull();
    expect(getSafeCallbackUrl("http://evil.com/samples")).toBeNull();
    expect(getSafeCallbackUrl("//evil.com")).toBeNull();
    // "\\" in source is one real backslash: these are /\evil.com and /\/evil.com.
    expect(getSafeCallbackUrl("/\\evil.com")).toBeNull();
    expect(getSafeCallbackUrl("/\\/evil.com")).toBeNull();
    expect(getSafeCallbackUrl("/samples\\..\\evil")).toBeNull();
    expect(getSafeCallbackUrl("javascript:alert(1)")).toBeNull();
    expect(getSafeCallbackUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(getSafeCallbackUrl("evil.com")).toBeNull();
    expect(getSafeCallbackUrl("samples/123")).toBeNull();
    expect(getSafeCallbackUrl(" /samples")).toBeNull();
  });

  it("rejects control characters that browsers strip, which could form //host", () => {
    expect(getSafeCallbackUrl("/\t/evil.com")).toBeNull();
    expect(getSafeCallbackUrl("/\n/evil.com")).toBeNull();
    expect(getSafeCallbackUrl("/samples\r\nSet-Cookie: x=1")).toBeNull();
  });

  it("rejects the auth pages, with or without a query, hash or trailing slash", () => {
    expect(getSafeCallbackUrl("/login")).toBeNull();
    expect(getSafeCallbackUrl("/register")).toBeNull();
    expect(getSafeCallbackUrl("/login?callbackUrl=/samples")).toBeNull();
    expect(getSafeCallbackUrl("/register?role=PRODUCER")).toBeNull();
    expect(getSafeCallbackUrl("/login/")).toBeNull();
    expect(getSafeCallbackUrl("/login#top")).toBeNull();
  });

  it("does not confuse look-alike paths with the excluded ones", () => {
    expect(getSafeCallbackUrl("/login-help")).toBe("/login-help");
    expect(getSafeCallbackUrl("/registered")).toBe("/registered");
  });

  it("returns null for missing, empty or oversized values", () => {
    expect(getSafeCallbackUrl(null)).toBeNull();
    expect(getSafeCallbackUrl(undefined)).toBeNull();
    expect(getSafeCallbackUrl("")).toBeNull();
    expect(getSafeCallbackUrl(`/${"a".repeat(2001)}`)).toBeNull();
  });
});

describe("withCallbackUrl", () => {
  it("adds an encoded callbackUrl to auth links", () => {
    expect(withCallbackUrl("/login", "/samples/123?bpm=90")).toBe(
      "/login?callbackUrl=%2Fsamples%2F123%3Fbpm%3D90",
    );
  });

  it("keeps the #hash, so a landing-page section survives the login", () => {
    expect(withCallbackUrl("/login", "/#how-it-works")).toBe("/login?callbackUrl=%2F%23how-it-works");
    expect(withCallbackUrl("/login", "/")).toBe("/login?callbackUrl=%2F");
  });

  it("keeps an existing query string", () => {
    expect(withCallbackUrl("/register?role=PRODUCER", "/samples")).toBe(
      "/register?role=PRODUCER&callbackUrl=%2Fsamples",
    );
  });

  it("leaves the link unchanged when the callback is unsafe or excluded", () => {
    expect(withCallbackUrl("/login", "https://evil.com")).toBe("/login");
    expect(withCallbackUrl("/login", "/register")).toBe("/login");
    expect(withCallbackUrl("/login", null)).toBe("/login");
  });
});

describe("isProtectedPath", () => {
  it("is true for each role workspace and its sub-routes", () => {
    expect(isProtectedPath("/producer")).toBe(true);
    expect(isProtectedPath("/producer/requests")).toBe(true);
    expect(isProtectedPath("/rights-holder")).toBe(true);
    expect(isProtectedPath("/rights-holder/samples")).toBe(true);
    expect(isProtectedPath("/admin")).toBe(true);
    expect(isProtectedPath("/admin/users")).toBe(true);
    expect(isProtectedPath("/admin/users/42?tab=audit")).toBe(true);
  });

  it("is false for public pages", () => {
    expect(isProtectedPath("/")).toBe(false);
    expect(isProtectedPath("/samples")).toBe(false);
    expect(isProtectedPath("/samples/123")).toBe(false);
    expect(isProtectedPath("/samples?genre=soul")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
  });

  it("is not fooled by look-alike paths", () => {
    expect(isProtectedPath("/producers")).toBe(false);
    expect(isProtectedPath("/administrator")).toBe(false);
    expect(isProtectedPath("/samples/producer")).toBe(false);
    expect(isProtectedPath("/samples?next=/admin")).toBe(false);
  });
});

describe("default routes", () => {
  it("send signed-in users and workspace sign-outs to the catalogue", () => {
    expect(DEFAULT_AUTHENTICATED_ROUTE).toBe("/samples");
    expect(DEFAULT_LOGOUT_FROM_PROTECTED_ROUTE).toBe("/samples");
    expect(isProtectedPath(DEFAULT_LOGOUT_FROM_PROTECTED_ROUTE)).toBe(false);
  });
});
