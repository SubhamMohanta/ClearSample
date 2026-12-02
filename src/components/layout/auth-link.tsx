"use client";

import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ComponentProps, type MouseEvent, Suspense } from "react";
import { buildCurrentReturnUrl, CALLBACK_PARAM, withCallbackUrl } from "@/lib/redirect";
import { ROUTES } from "@/lib/routes";

type AuthLinkProps = Omit<ComponentProps<typeof NextLink>, "href"> & {
  to: "login" | "register";
  /** Extra query for the auth page, e.g. "role=PRODUCER". */
  query?: string;
};

/**
 * A link to /login or /register that remembers exactly where the visitor is,
 * so they come back to the same place after signing in.
 *
 * Two layers:
 *   1. The href carries the current path and query string (known while
 *      rendering), so "open in new tab" and no-JavaScript visits still work.
 *   2. On click, the destination is rebuilt from window.location, which also
 *      has the #hash. Next.js's hooks never see the hash, so this is the only
 *      way "/#how-it-works" survives the trip through the login page.
 *
 * On /login or /register themselves, the existing callbackUrl is carried
 * across instead, so switching between the two forms doesn't lose it.
 *
 * useSearchParams needs a Suspense boundary on statically built pages; until
 * it resolves, the plain link is shown.
 */
export function AuthLink({ to, query, ...linkProps }: AuthLinkProps) {
  const base = query ? `${ROUTES[to]}?${query}` : ROUTES[to];
  return (
    <Suspense fallback={<NextLink href={base} {...linkProps} />}>
      <AuthLinkWithCallback base={base} {...linkProps} />
    </Suspense>
  );
}

function AuthLinkWithCallback({
  base,
  onClick,
  ...linkProps
}: Omit<AuthLinkProps, "to" | "query"> & { base: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isAuthPage = pathname === ROUTES.login || pathname === ROUTES.register;
  const queryString = searchParams.toString();
  const renderedCallback = isAuthPage
    ? searchParams.get(CALLBACK_PARAM)
    : queryString
      ? `${pathname}?${queryString}`
      : pathname;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Let the browser handle new-tab / new-window clicks with the plain href.
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (isAuthPage) return;

    event.preventDefault();
    router.push(withCallbackUrl(base, buildCurrentReturnUrl()));
  };

  return <NextLink href={withCallbackUrl(base, renderedCallback)} onClick={handleClick} {...linkProps} />;
}
