"use client";

import { Button, Drawer } from "@heroui/react";
import { LogOut, Menu } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import type { Role } from "@/generated/prisma/enums";
import { AiAssistant } from "@/components/features/ai/ai-assistant";
import { BrutalistLoader } from "@/components/ui/brutalist-loader";
import { RoleBadge } from "@/components/ui/role-badge";
import { useSignOut } from "@/hooks/use-sign-out";
import { DEFAULT_AUTHENTICATED_ROUTE } from "@/lib/redirect";
import { isSectionActive, WORKSPACES } from "@/lib/workspace-nav";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export type ShellUser = { name: string; email: string; role: Role };

/**
 * The frame around every workspace page (producer, rights holder, admin).
 *
 * Desktop: a sidebar with the role's sections, the signed-in user, the theme
 * toggle and Sign out. Phones: a top bar whose menu button opens the same
 * sidebar in a Drawer, which closes on navigation, Escape or a backdrop tap.
 *
 * This component only renders. The role layouts check the session on the
 * server before rendering it.
 */
export function DashboardShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const pathname = usePathname();
  // The menu remembers the page it was opened on, so it is open only on that
  // page: any navigation (a sidebar link, Back/Forward, a link inside the
  // page) closes it without an effect. Escape and the backdrop close it
  // through the Drawer's onOpenChange.
  const [menuOpenedOn, setMenuOpenedOn] = useState<string | null>(null);
  const isMenuOpen = menuOpenedOn === pathname;
  const setMenuOpen = (open: boolean) => setMenuOpenedOn(open ? pathname : null);
  const workspace = WORKSPACES[user.role];

  const current =
    workspace.sections.find((section, index) => isSectionActive(pathname, section.href, index === 0)) ??
    workspace.sections[0];

  return (
    <div className="flex min-h-dvh flex-col sm:p-4 lg:p-6">
      <div className="mx-auto flex w-full max-w-7xl flex-1 border-ink bg-surface sm:border-2">
        <aside className="hidden w-64 shrink-0 border-e-2 border-ink md:flex">
          <SidebarContent user={user} pathname={pathname} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-stretch border-b-2 border-ink bg-surface">
            <div className="flex items-center border-e-2 border-ink px-4 md:hidden">
              <Logo href={DEFAULT_AUTHENTICATED_ROUTE} />
            </div>
            <p className="hidden items-center gap-2 px-6 caps md:flex">
              <span className="text-muted">{workspace.title}</span>
              <span aria-hidden="true" className="text-muted">
                /
              </span>
              <span>{current?.label}</span>
            </p>
            <div className="ms-auto flex items-center border-s-2 border-ink px-2 md:hidden">
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label="Open workspace menu"
                aria-expanded={isMenuOpen}
                onPress={() => setMenuOpen(true)}
              >
                <Menu aria-hidden="true" className="size-5" />
              </Button>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 p-5 sm:p-8 lg:p-10">
            {children}
          </main>
        </div>
      </div>

      <Drawer.Backdrop isOpen={isMenuOpen} onOpenChange={setMenuOpen}>
        {/* The panel's width comes from HeroUI (w-80, max 85vw); Drawer.Content is a full-screen wrapper. */}
        <Drawer.Content placement="left">
          <Drawer.Dialog aria-label="Workspace menu" className="p-0">
            <Drawer.CloseTrigger />
            <Drawer.Body className="flex p-0">
              <SidebarContent user={user} pathname={pathname} onNavigate={() => setMenuOpen(false)} />
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>

      <AiAssistant role={user.role} />
    </div>
  );
}

function SidebarContent({
  user,
  pathname,
  onNavigate,
}: {
  user: ShellUser;
  pathname: string;
  onNavigate?: () => void;
}) {
  const workspace = WORKSPACES[user.role];
  const { signOut, isSigningOut } = useSignOut();

  return (
    <div className="flex w-full flex-col">
      <div className="flex h-16 shrink-0 items-center border-b-2 border-ink px-5">
        <Logo href={DEFAULT_AUTHENTICATED_ROUTE} onNavigate={onNavigate} />
      </div>

      <div className="space-y-2 border-b-2 border-ink px-5 py-4">
        <p className="caps text-muted">{workspace.title}</p>
        <RoleBadge role={user.role} />
      </div>

      <nav aria-label="Workspace navigation">
        <ul>
          {workspace.sections.map((section, index) => {
            const isActive = isSectionActive(pathname, section.href, index === 0);
            return (
              <li key={section.href}>
                <NextLink
                  href={section.href}
                  onClick={onNavigate}
                  aria-current={isActive ? "page" : undefined}
                  className="flex border-b-2 border-ink px-5 py-3 caps outline-none transition-colors hover:bg-default focus-visible:bg-default aria-[current=page]:bg-ink aria-[current=page]:text-surface"
                >
                  {section.label}
                </NextLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-auto border-t-2 border-ink">
        <div className="space-y-0.5 px-5 py-4">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate font-data text-xs text-muted">{user.email}</p>
        </div>
        <div className="flex items-stretch border-t-2 border-ink">
          <div className="flex items-center border-e-2 border-ink px-2">
            <ThemeToggle />
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={isSigningOut}
            className="flex flex-1 items-center justify-center gap-2 px-4 py-3 caps outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface"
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
        </div>
      </div>
    </div>
  );
}
