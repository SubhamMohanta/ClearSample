import type { ReactNode } from "react";

/**
 * Two-cell layout for the login and register pages, matching the landing
 * hero: a heavy headline cell on the left, the form on the right.
 */
export function AuthPanel({
  title,
  intro,
  children,
}: {
  title: ReactNode;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="auth-title" className="grid flex-1 md:grid-cols-[1fr_1.15fr]">
      <div className="flex flex-col justify-between gap-8 border-b-2 border-ink p-5 sm:p-8 md:border-e-2 md:border-b-0 lg:p-10">
        <h1 id="auth-title" className="text-display text-[clamp(3.5rem,9vw,7.5rem)]">
          {title}
        </h1>
        <div className="max-w-sm space-y-3 text-sm leading-relaxed text-muted">{intro}</div>
      </div>
      <div className="p-5 sm:p-8 lg:p-10">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </div>
    </section>
  );
}
