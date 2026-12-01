import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { WaveformGlyph } from "@/components/layout/logo";
import { LANDING_SECTIONS, ROUTES } from "@/lib/routes";

const ROLES = [
  { role: "PRODUCER", title: "Producer", text: "I want to sample music" },
  { role: "RIGHTS_HOLDER", title: "Rights holder", text: "I own masters or publishing" },
] as const;

/** "Pick your side": the two account types, each a link into registration. */
export function RolePicker() {
  return (
    <section
      id={LANDING_SECTIONS.roles}
      aria-labelledby="roles-title"
      className="grid md:grid-cols-[auto_1fr_1.4fr]"
    >
      <div
        aria-hidden="true"
        className="hidden items-center justify-center border-e-2 border-ink bg-signal-yellow p-10 text-on-signal md:flex"
      >
        <WaveformGlyph className="size-24" />
      </div>

      <div className="flex flex-col justify-between gap-6 border-b-2 border-ink p-5 sm:p-8 md:border-e-2 md:border-b-0">
        <h2 id="roles-title" className="text-display text-6xl sm:text-7xl">
          Pick
          <br />
          your side.
        </h2>
        <p className="max-w-xs text-sm text-muted">You can browse first and decide later.</p>
      </div>

      <ul>
        {ROLES.map((item, index) => (
          <li key={item.role} className="border-b-2 border-ink last:border-b-0">
            <NextLink
              href={`${ROUTES.register}?role=${item.role}`}
              className="group grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 px-5 py-7 outline-none transition-colors hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface sm:px-8"
            >
              <span className="font-data text-sm">{String(index + 1).padStart(2, "0")}</span>
              <span>
                <span className="block caps text-base">{item.title}</span>
                <span className="text-sm text-muted group-hover:text-surface/70 group-focus-visible:text-surface/70">
                  {item.text}
                </span>
              </span>
              <ArrowUpRight aria-hidden="true" className="size-5" />
            </NextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
