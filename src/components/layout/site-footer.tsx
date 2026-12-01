import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { LEGAL_COPY } from "@/components/ui/legal-notice";
import { ROUTES } from "@/lib/routes";

const FOOTER_LINKS = [
  { label: "Catalogue", href: ROUTES.samples },
  { label: "Log in", href: ROUTES.login },
  { label: "Create an account", href: ROUTES.register },
];

/** Footer: a red call-to-action cell, the legal line, and a few links. */
export function SiteFooter() {
  return (
    <footer className="grid border-t-2 border-ink md:grid-cols-[1.1fr_1.5fr_1fr]">
      <NextLink
        href={ROUTES.register}
        className="flex items-end justify-between gap-6 border-b-2 border-ink bg-signal-red p-5 text-display text-4xl text-on-signal outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface sm:p-8 md:border-e-2 md:border-b-0"
      >
        <span>
          Clear your
          <br />
          next sample
        </span>
        <ArrowUpRight aria-hidden="true" className="size-7 shrink-0" />
      </NextLink>

      <div className="space-y-3 border-b-2 border-ink p-5 sm:p-8 md:border-e-2 md:border-b-0">
        <p className="caps">ClearSample</p>
        <p className="max-w-md text-xs leading-relaxed text-muted">{LEGAL_COPY.notLegalAdvice}</p>
      </div>

      <nav aria-label="Footer" className="flex flex-col justify-between gap-6 p-5 sm:p-8">
        <ul className="space-y-2">
          {FOOTER_LINKS.map((link) => (
            <li key={link.href}>
              <NextLink
                href={link.href}
                className="caps underline-offset-4 hover:underline focus-visible:underline"
              >
                {link.label}
              </NextLink>
            </li>
          ))}
        </ul>
        <p className="font-data text-xs text-muted">© {new Date().getFullYear()} ClearSample</p>
      </nav>
    </footer>
  );
}
