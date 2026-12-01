import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import type { Role } from "@/generated/prisma/enums";
import { RoleBadge } from "@/components/ui/role-badge";
import { WORKSPACES } from "@/lib/workspace-nav";

type OverviewUser = { name: string; email: string; role: Role };

/**
 * The landing screen of a workspace: who is signed in, and the sections of
 * this workspace. Sections that later phases deliver are labelled as not
 * built yet instead of linking to an empty page.
 */
export function WorkspaceOverview({ user }: { user: OverviewUser }) {
  const workspace = WORKSPACES[user.role];
  const sections = workspace.sections.slice(1);
  const firstName = user.name.split(" ")[0] ?? user.name;

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <p className="caps text-muted">{workspace.title}</p>
        <h1 className="text-display text-[clamp(3rem,7vw,5.5rem)]">Hello, {firstName}.</h1>
      </header>

      <section aria-labelledby="account-title">
        <h2 id="account-title" className="mb-3 caps">
          Signed in as
        </h2>
        <dl className="grid border-s-2 border-t-2 border-ink sm:grid-cols-3">
          <div className="space-y-1.5 border-e-2 border-b-2 border-ink p-4">
            <dt className="caps text-muted">Name</dt>
            <dd className="font-semibold">{user.name}</dd>
          </div>
          <div className="min-w-0 space-y-1.5 border-e-2 border-b-2 border-ink p-4">
            <dt className="caps text-muted">Email</dt>
            <dd className="truncate font-data text-sm">{user.email}</dd>
          </div>
          <div className="space-y-1.5 border-e-2 border-b-2 border-ink p-4">
            <dt className="caps text-muted">Role</dt>
            <dd>
              <RoleBadge role={user.role} />
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="sections-title">
        <h2 id="sections-title" className="mb-3 caps">
          Your workspace
        </h2>
        <ul className="grid border-s-2 border-t-2 border-ink sm:grid-cols-2">
          {sections.map((section) => (
            <li key={section.href} className="border-e-2 border-b-2 border-ink">
              {section.comingIn ? (
                <div className="flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="caps text-base">{section.label}</h3>
                    <span className="shrink-0 border border-current px-1.5 py-0.5 font-data text-[0.6875rem] text-muted">
                      Not built yet · {section.comingIn}
                    </span>
                  </div>
                  <p className="text-sm text-muted">{section.description}</p>
                </div>
              ) : (
                <NextLink
                  href={section.href}
                  className="group flex h-full flex-col gap-3 p-5 outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="caps text-base">{section.label}</span>
                    <ArrowUpRight aria-hidden="true" className="size-5" />
                  </span>
                  <span className="text-sm text-muted group-hover:text-surface/70">
                    {section.description}
                  </span>
                </NextLink>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
