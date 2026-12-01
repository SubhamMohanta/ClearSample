/*
 * Redirect rules for signing in and out.
 *
 * ClearSample is one site on one origin: public pages, auth pages and the
 * role workspaces all live under the same host, so it deploys the same way
 * on localhost:3000 and on a hosted domain. Moving between them is always a
 * path on this site, never another origin.
 *
 * When someone starts logging in from a page such as /samples/<id> or
 * /#how-it-works, the login link carries that place as ?callbackUrl=..., and
 * after a successful sign-in they are sent back there.
 *
 * The value comes from the URL, so anyone can put anything in it. Redirecting
 * to it unchecked would be an "open redirect": a link to our real login page
 * that forwards victims to an attacker's site. getSafeCallbackUrl is the one
 * gate every redirect goes through.
 */

export const CALLBACK_PARAM = "callbackUrl";

/** Where a signed-in user goes when no (safe) callbackUrl says otherwise. */
export const DEFAULT_AUTHENTICATED_ROUTE = "/samples";

/** Where a user lands after signing out from inside a workspace. */
export const DEFAULT_LOGOUT_FROM_PROTECTED_ROUTE = "/samples";

/** Returning to these after logging in would make no sense. */
const AUTH_PATHS = new Set(["/login", "/register"]);

/**
 * Returns `rawUrl` when it is a safe place on this site to return to after
 * logging in, otherwise null. The query string and #fragment are kept intact.
 *
 * Accepted: any path on this site, including the landing page and its
 * sections ("/", "/#how-it-works", "/samples?genre=jazz", "/samples/123#licensing").
 *
 * Rejected:
 *   - anything that is not a path starting with one "/" (absolute URLs,
 *     "javascript:..." and other schemes, "//host" and "/\host", which
 *     browsers treat as another site)
 *   - anything containing a backslash or control character (browsers
 *     normalise these in surprising ways)
 *   - the auth pages themselves ("/login", "/register")
 */
export function getSafeCallbackUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 2000) return null;
  if (!rawUrl.startsWith("/") || rawUrl.startsWith("//")) return null;
  // Backslashes and control characters (tab, newline...) can be turned into "//" by browsers.
  if (/[\\\u0000-\u001f\u007f]/.test(rawUrl)) return null;

  // Resolve it the way a browser would; it must stay on the placeholder origin.
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, "http://internal.invalid");
  } catch {
    return null;
  }
  if (parsed.origin !== "http://internal.invalid") return null;

  // Compare without a trailing slash, so "/login/" is excluded like "/login".
  const path = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : parsed.pathname;
  if (AUTH_PATHS.has(path)) return null;

  return rawUrl;
}

/**
 * Adds ?callbackUrl=... to an auth link when the callback is safe; otherwise
 * returns the link unchanged. Keeps any query string `href` already has.
 *
 * withCallbackUrl("/login", "/#how-it-works")        -> "/login?callbackUrl=%2F%23how-it-works"
 * withCallbackUrl("/register?role=PRODUCER", "/x")   -> "/register?role=PRODUCER&callbackUrl=%2Fx"
 */
export function withCallbackUrl(href: string, callbackUrl: string | null | undefined): string {
  const safe = getSafeCallbackUrl(callbackUrl);
  if (!safe) return href;
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}${CALLBACK_PARAM}=${encodeURIComponent(safe)}`;
}

/**
 * The page the visitor is on right now, as path + query + #hash.
 *
 * Browser only, and meant to be called at click time: Next.js's usePathname
 * and useSearchParams never include the #hash, so "/#how-it-works" can only
 * be read from window.location.
 */
export function buildCurrentReturnUrl(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}`;
}

/** The signed-in-only areas of the app: one workspace per role. */
const PROTECTED_ROOTS = ["/producer", "/rights-holder", "/admin"] as const;

/**
 * True for a role workspace or any page inside one ("/producer",
 * "/admin/users"). Look-alikes such as "/producers" or "/administrator" are
 * not protected paths.
 *
 * Used on sign-out: someone leaving a workspace must be moved to a public
 * page, while someone on a public page can stay where they are.
 */
export function isProtectedPath(pathname: string): boolean {
  const path = pathname.split(/[?#]/)[0] ?? "";
  return PROTECTED_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
}
