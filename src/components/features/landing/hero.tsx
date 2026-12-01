import { buttonVariants } from "@heroui/styles";
import { ArrowUpRight } from "lucide-react";
import NextLink from "next/link";
import { ROUTES } from "@/lib/routes";
import { StudioSlideshow } from "./studio-slideshow";

/** Hero row: a heavy headline cell on the left, a studio photo slideshow on the right. */
export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="grid border-b-2 border-ink md:grid-cols-[1.15fr_1fr]">
      <div className="flex flex-col justify-between gap-12 border-b-2 border-ink p-5 sm:p-8 md:border-e-2 md:border-b-0 lg:p-10">
        <h1 id="hero-title" className="text-display text-[clamp(4.25rem,12vw,9.5rem)]">
          Clear
          <br />
          the
          <br />
          sample.
        </h1>

        <div className="space-y-6">
          <p className="flex items-center gap-2.5 caps">
            <span aria-hidden="true" className="size-3 border-2 border-ink bg-signal-yellow" />
            Sample clearance for independent music
          </p>
          <p className="max-w-md text-base leading-relaxed text-muted">
            Find a sample, ask the people who own it, and keep every offer and decision on record.
          </p>
          <NextLink href={ROUTES.samples} className={buttonVariants({ size: "lg" })}>
            Browse catalogue
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </NextLink>
        </div>
      </div>

      <StudioSlideshow />
    </section>
  );
}
