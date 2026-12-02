"use client";

import { Skeleton } from "@heroui/react";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import type { ReactNode } from "react";

/** Page title block used at the top of every workspace page. */
export function WorkspacePageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-3">
        <p className="caps text-muted">{eyebrow}</p>
        <h1 className="text-display text-[clamp(2.75rem,6vw,4.5rem)]">{title}</h1>
        {description ? <p className="max-w-2xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </header>
  );
}

/**
 * One number with a label. `value` undefined shows a skeleton; `href` turns
 * the card into a link to the list it summarises.
 */
export function KpiCard({
  label,
  value,
  hint,
  href,
  tone = "default",
}: {
  label: string;
  value: number | undefined;
  hint?: string;
  href?: string;
  tone?: "default" | "attention";
}) {
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="caps">{label}</span>
        {href ? <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" /> : null}
      </span>
      {value === undefined ? (
        <Skeleton className="h-12 w-16" />
      ) : (
        <span className="text-display text-6xl">{value}</span>
      )}
      {hint ? <span className="text-xs text-muted group-hover:text-current">{hint}</span> : null}
    </>
  );

  const base = `group flex h-full flex-col gap-3 border-e-2 border-b-2 border-ink p-5 ${
    tone === "attention" && value ? "bg-signal-yellow text-on-signal" : ""
  }`;

  return href ? (
    <NextLink
      href={href}
      className={`${base} outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface`}
    >
      {body}
    </NextLink>
  ) : (
    <div className={base}>{body}</div>
  );
}

/** A row of KPI cards sharing the brutalist grid borders. */
export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="grid border-s-2 border-t-2 border-ink sm:grid-cols-3">{children}</div>;
}

export type FilterOption = { value: string; label: string };

/**
 * Filter links (not buttons): each option is a URL, so filters survive
 * reloads, Back and sharing. The active one carries aria-current.
 */
export function FilterLinks({
  label,
  options,
  active,
  hrefFor,
}: {
  label: string;
  options: FilterOption[];
  active: string;
  hrefFor: (value: string) => string;
}) {
  return (
    <nav aria-label={label} className="mb-6">
      <ul className="flex flex-wrap border-s-2 border-t-2 border-ink">
        {options.map((option) => (
          <li key={option.value} className="flex">
            <NextLink
              href={hrefFor(option.value)}
              scroll={false}
              aria-current={option.value === active ? "page" : undefined}
              className="border-e-2 border-b-2 border-ink px-4 py-2.5 caps outline-none transition-colors hover:bg-default focus-visible:bg-default aria-[current=page]:bg-ink aria-[current=page]:text-surface"
            >
              {option.label}
            </NextLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A label/value pair in the brutalist definition grid. */
export function DetailCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 border-e-2 border-b-2 border-ink p-3">
      <dt className="caps text-muted">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

/**
 * The frame for a data table. Tables can be wider than a phone screen, so the
 * region scrolls sideways instead of the page; it is focusable so keyboard
 * users can scroll it too, and named so screen readers announce what it holds.
 */
export function TableRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto border-2 border-ink outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      {children}
    </div>
  );
}

/** A column heading with the shared table styling. */
export function ColumnHeader({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <th scope="col" className={`px-3 py-2 text-start caps whitespace-nowrap ${className}`}>
      {children}
    </th>
  );
}
