"use client";

import { Button, Drawer } from "@heroui/react";
import { ArrowUpRight, LogOut, Menu } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useSignOut } from "@/hooks/use-sign-out";
import { DEFAULT_AUTHENTICATED_ROUTE } from "@/lib/redirect";
import { DASHBOARD_BY_ROLE, LANDING_SECTIONS, ROUTES } from "@/lib/routes";
import { AuthLink } from "./auth-link";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

type NavItem = { label: string; href: string };

const NAV_ITEMS: NavItem[] = [
  { label: "Catalogue", href: ROUTES.samples },
  { label: "How it works", href: `/#${LANDING_SECTIONS.howItWorks}` },
];

/** A header cell link: uppercase label that inverts to ink on hover. */
const CELL_LINK =
  "flex items-center border-ink px-5 caps outline-none transition-colors " +
  "hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface " +
  "aria-[current=page]:bg-ink aria-[current=page]:text-surface";

const YELLOW_CELL =
  "flex items-center gap-2 border-ink bg-signal-yellow px-5 caps text-on-signal outline-none " +
  "transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface";

const DRAWER_ROW_BASE =
  "flex w-full items-center justify-between border-b-2 border-ink px-5 py-4 text-display text-3xl";

const DRAWER_ROW =
  `${DRAWER_ROW_BASE} text-foreground transition-colors hover:bg-ink hover:text-surface ` +
  "aria-[current=page]:bg-ink aria-[current=page]:text-surface";

const DRAWER_ROW_YELLOW = `${DRAWER_ROW_BASE} bg-signal-yellow text-on-signal`;

/**
 * Public site header: one row of cells split by ink rules.
 *
 * Signed out: Log in and a yellow Get started cell.
 * Signed in:  a yellow Dashboard cell (the user's own workspace) and Sign out.
 *
 * Who is signed in comes from /api/v1/auth/session in the browser, so public
 * pages stay static. Until that answer arrives the account cells are left
 * blank rather than guessing. Phones (< md) get the same links in a Drawer.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [isMenuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  const session = useCurrentUser();
  const user = session.data ?? null;
  const isSessionKnown = !session.isPending;
  const { signOut, isSigningOut } = useSignOut();

  const isActive = (href: string) => !href.includes("#") && pathname.startsWith(href);
  const dashboardHref = user ? DASHBOARD_BY_ROLE[user.role] : null;
  // Signed-in users treat the catalogue as home; visitors get the landing page.
  const brandHref = user ? DEFAULT_AUTHENTICATED_ROUTE : ROUTES.home;

  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-surface">
      <div className="flex h-16 items-stretch">
        <div className="flex items-center border-e-2 border-ink px-4 sm:px-5">
          <Logo href={brandHref} />
        </div>

        <p className="hidden items-center border-e-2 border-ink px-5 caps text-muted lg:flex">
          Sample
          <br />
          clearance tool
        </p>

        <nav aria-label="Main navigation" className="hidden md:flex">
          <ul className="flex">
            {NAV_ITEMS.map((item) => (
              <li key={item.href} className="flex">
                <NextLink
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`${CELL_LINK} border-e-2`}
                >
                  {item.label}
                </NextLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ms-auto flex items-stretch">
          <div className="flex items-center border-s-2 border-ink px-2">
            <ThemeToggle />
          </div>

          {!isSessionKnown ? (
            <div aria-hidden="true" className="hidden w-56 border-s-2 border-ink md:block" />
          ) : user && dashboardHref ? (
            <>
              <button
                type="button"
                onClick={() => void signOut()}
                disabled={isSigningOut}
                className={`${CELL_LINK} hidden gap-2 border-s-2 md:flex`}
              >
                {isSigningOut ? (
                  <BrutalistLoader variant="inline" size="sm" label="CLEARING SESSION..." />
                ) : (
                  <>
                    <LogOut aria-hidden="true" className="size-4" />
                    Sign out
                  </>
                )}
              </button>
              <NextLink href={dashboardHref} className={`${YELLOW_CELL} hidden border-s-2 md:flex`}>
                Dashboard
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </NextLink>
            </>
          ) : (
            <>
              <AuthLink
                to="login"
                aria-current={isActive(ROUTES.login) ? "page" : undefined}
                className={`${CELL_LINK} hidden border-s-2 md:flex`}
              >
                Log in
              </AuthLink>
              <AuthLink to="register" className={`${YELLOW_CELL} hidden border-s-2 md:flex`}>
                Get started
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </AuthLink>
            </>
          )}

          <div className="flex items-center border-s-2 border-ink px-2 md:hidden">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Open menu"
              aria-expanded={isMenuOpen}
              onPress={() => setMenuOpen(true)}
            >
              <Menu aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </div>
      </div>

      <Drawer.Backdrop isOpen={isMenuOpen} onOpenChange={setMenuOpen}>
        {/* The panel's width comes from HeroUI (w-80, max 85vw); Drawer.Content is a full-screen wrapper. */}
        <Drawer.Content placement="right">
          <Drawer.Dialog aria-label="Menu" className="p-0">
            <Drawer.CloseTrigger />
            <Drawer.Header className="h-16 justify-center border-b-2 border-ink px-5">
              <Logo href={brandHref} onNavigate={closeMenu} />
            </Drawer.Header>
            <Drawer.Body className="p-0">
              <nav aria-label="Mobile navigation">
                <ul>
                  {NAV_ITEMS.map((item) => (
                    <li key={item.href}>
                      <NextLink
                        href={item.href}
                        onClick={closeMenu}
                        aria-current={isActive(item.href) ? "page" : undefined}
                        className={DRAWER_ROW}
                      >
                        {item.label}
                        <ArrowUpRight aria-hidden="true" className="size-5" />
                      </NextLink>
                    </li>
                  ))}

                  {user && dashboardHref ? (
                    <>
                      <li>
                        <NextLink
                          href={dashboardHref}
                          onClick={closeMenu}
                          className={DRAWER_ROW_YELLOW}
                        >
                          Dashboard
                          <ArrowUpRight aria-hidden="true" className="size-5" />
                        </NextLink>
                      </li>
                      <li>
                        <button
                          type="button"
                          disabled={isSigningOut}
                          onClick={() => {
                            closeMenu();
                            void signOut();
                          }}
                          className={DRAWER_ROW}
                        >
                          Sign out
                          <LogOut aria-hidden="true" className="size-5" />
                        </button>
                      </li>
                    </>
                  ) : (
                    <>
                      <li>
                        <AuthLink
                          to="login"
                          onClick={closeMenu}
                          aria-current={isActive(ROUTES.login) ? "page" : undefined}
                          className={DRAWER_ROW}
                        >
                          Log in
                          <ArrowUpRight aria-hidden="true" className="size-5" />
                        </AuthLink>
                      </li>
                      <li>
                        <AuthLink
                          to="register"
                          onClick={closeMenu}
                          className={DRAWER_ROW_YELLOW}
                        >
                          Get started
                          <ArrowUpRight aria-hidden="true" className="size-5" />
                        </AuthLink>
                      </li>
                    </>
                  )}
                </ul>
              </nav>
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </header>
  );
}
