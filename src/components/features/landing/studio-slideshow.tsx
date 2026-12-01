"use client";

import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { type ComponentType, useEffect, useState } from "react";
import { MixerArt, MonitorArt, SamplerArt, TurntableArt } from "./studio-art";

type Slide = {
  Art: ComponentType<{ label: string; isActive: boolean; className?: string }>;
  label: string;
  caption: string;
};

/* The illustrations are drawn in studio-art.tsx. To change the slideshow, edit this list. */
const SLIDES: Slide[] = [
  { Art: TurntableArt, label: "Illustration of a turntable playing a record", caption: "Turntable" },
  { Art: MixerArt, label: "Illustration of a mixing desk with five faders", caption: "Mixing desk" },
  { Art: SamplerArt, label: "Illustration of a sampler with nine pads", caption: "Sampler" },
  { Art: MonitorArt, label: "Illustration of a studio monitor speaker", caption: "Studio monitor" },
];

const INTERVAL_MS = 2800;

const CONTROL =
  "flex size-11 items-center justify-center border-s-2 border-ink outline-none transition-colors " +
  "hover:bg-ink hover:text-surface focus-visible:bg-ink focus-visible:text-surface";

/**
 * Hero slideshow of flat, colourful studio-gear illustrations.
 *
 * Slides cross-fade every five seconds. Auto-advance stops while the pointer
 * or keyboard focus is inside, when the visitor presses pause, and for
 * anyone whose system asks for reduced motion. Previous/next always work.
 */
export function StudioSlideshow() {
  const [index, setIndex] = useState(0);
  const [isPaused, setPaused] = useState(false);
  const [isEngaged, setEngaged] = useState(false);

  const count = SLIDES.length;
  const go = (step: number) => setIndex((current) => (current + step + count) % count);

  useEffect(() => {
    if (isPaused || isEngaged) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, isEngaged, count]);

  const active = SLIDES[index];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Studio gear illustrations"
      className="relative isolate flex min-h-[26rem] flex-col justify-between overflow-hidden"
      onPointerEnter={() => setEngaged(true)}
      onPointerLeave={() => setEngaged(false)}
      onFocus={() => setEngaged(true)}
      onBlur={() => setEngaged(false)}
    >
      {SLIDES.map(({ Art, label }, slideIndex) => (
        <Art
          key={label}
          label={label}
          isActive={slideIndex === index}
          className={`absolute inset-0 -z-10 size-full transition-opacity duration-500 motion-reduce:transition-none ${
            slideIndex === index ? "opacity-100" : "opacity-0"
          }`}
        />
      ))}

      <p className="self-start border-e-2 border-b-2 border-ink bg-surface px-3 py-2 font-data text-xs text-foreground">
        {String(index + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
      </p>

      <div className="flex items-stretch justify-between border-t-2 border-ink bg-surface text-foreground">
        <p aria-live="polite" className="flex items-center px-4 caps">
          {active?.caption}
        </p>
        <div className="flex">
          <button type="button" aria-label="Previous slide" className={CONTROL} onClick={() => go(-1)}>
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label={isPaused ? "Play slideshow" : "Pause slideshow"}
            aria-pressed={isPaused}
            className={CONTROL}
            onClick={() => setPaused((value) => !value)}
          >
            {isPaused ? (
              <Play aria-hidden="true" className="size-4" />
            ) : (
              <Pause aria-hidden="true" className="size-4" />
            )}
          </button>
          <button type="button" aria-label="Next slide" className={CONTROL} onClick={() => go(1)}>
            <ArrowRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
