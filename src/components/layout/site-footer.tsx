import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { LEGAL_COPY } from "@/components/ui/legal-notice";
import { ROUTES } from "@/lib/routes";
import { AuthLink } from "./auth-link";

const FOOTER_LINK = "caps underline-offset-4 hover:underline focus-visible:underline";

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

      <nav aria-label="Footer navigation" className="flex flex-col justify-between gap-6 p-5 sm:p-8">
        <ul className="space-y-2">
          <li>
            <NextLink href={ROUTES.samples} className={FOOTER_LINK}>
              Catalogue
            </NextLink>
          </li>
          {/* AuthLink remembers the current page, so signing in from here returns here. */}
          <li>
            <AuthLink to="login" className={FOOTER_LINK}>
              Log in
            </AuthLink>
          </li>
          <li>
            <AuthLink to="register" className={FOOTER_LINK}>
              Create an account
            </AuthLink>
          </li>
        </ul>
        <p className="font-data text-xs text-muted">© {new Date().getFullYear()} ClearSample</p>
      </nav>
    </footer>
  );
}
