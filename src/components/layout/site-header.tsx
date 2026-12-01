"use client";

import { Button, Drawer } from "@heroui/react";
import { ArrowUpRight, Menu } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LANDING_SECTIONS, ROUTES } from "@/lib/routes";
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

/**
 * Public site header: one row of cells split by ink rules.
 *
 * Desktop: logo, tagline, links, theme toggle, Log in, and a yellow
 * Get started cell. Phones (< md): logo, theme toggle and a menu button that
 * opens a HeroUI Drawer with the same links.
 *
 * The signed-in user menu replaces the auth cells in Phase 2.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [isMenuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  const isActive = (href: string) => !href.includes("#") && pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-surface">
      <a
        href="#main"
        className="sr-only caps focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-50 focus:bg-signal-yellow focus:px-3 focus:py-2 focus:text-on-signal"
      >
        Skip to content
      </a>

      <div className="flex h-16 items-stretch">
        <div className="flex items-center border-e-2 border-ink px-4 sm:px-5">
          <Logo />
        </div>

        <p className="hidden items-center border-e-2 border-ink px-5 caps text-muted lg:flex">
          Sample
          <br />
          clearance tool
        </p>

        <nav aria-label="Main" className="hidden md:flex">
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
          <NextLink
            href={ROUTES.login}
            aria-current={isActive(ROUTES.login) ? "page" : undefined}
            className={`${CELL_LINK} hidden border-s-2 md:flex`}
          >
            Log in
          </NextLink>
          <NextLink
            href={ROUTES.register}
            className="hidden items-center gap-2 border-s-2 border-ink bg-signal-yellow px-5 caps text-on-signal outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface md:flex"
          >
            Get started
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </NextLink>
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
              <Logo onNavigate={closeMenu} />
            </Drawer.Header>
            <Drawer.Body className="p-0">
              <nav aria-label="Mobile">
                <ul>
                  {[...NAV_ITEMS, { label: "Log in", href: ROUTES.login }].map((item) => (
                    <li key={item.href}>
                      <NextLink
                        href={item.href}
                        onClick={closeMenu}
                        aria-current={isActive(item.href) ? "page" : undefined}
                        className="flex items-center justify-between border-b-2 border-ink px-5 py-4 text-display text-3xl text-foreground transition-colors hover:bg-ink hover:text-surface aria-[current=page]:bg-ink aria-[current=page]:text-surface"
                      >
                        {item.label}
                        <ArrowUpRight aria-hidden="true" className="size-5" />
                      </NextLink>
                    </li>
                  ))}
                  <li>
                    <NextLink
                      href={ROUTES.register}
                      onClick={closeMenu}
                      className="flex items-center justify-between border-b-2 border-ink bg-signal-yellow px-5 py-4 text-display text-3xl text-on-signal"
                    >
                      Get started
                      <ArrowUpRight aria-hidden="true" className="size-5" />
                    </NextLink>
                  </li>
                </ul>
              </nav>
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </header>
  );
}
