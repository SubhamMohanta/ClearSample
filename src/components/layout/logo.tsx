import NextLink from "next/link";
import { ROUTES } from "@/lib/routes";

/** The waveform glyph on its own; its loudest bar is the "cleared" one. Colour via `currentColor`. */
export function WaveformGlyph({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className={className} fill="currentColor">
      <rect x="4" y="10" width="3" height="8" />
      <rect x="9.5" y="6" width="3" height="16" />
      <rect x="15.5" y="2" width="3" height="24" />
      <rect x="21" y="8" width="3" height="12" />
    </svg>
  );
}

/** The ClearSample mark: the waveform glyph on a square of ink. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center bg-ink text-surface ${className}`}
    >
      <WaveformGlyph className="size-[70%]" />
    </span>
  );
}

/**
 * The brand link. Signed-out visitors go to the landing page; callers pass
 * `href` to send signed-in users to the catalogue instead.
 */
export function Logo({ onNavigate, href = ROUTES.home }: { onNavigate?: () => void; href?: string }) {
  return (
    <NextLink
      href={href}
      onClick={onNavigate}
      aria-label={href === ROUTES.home ? "ClearSample home" : "ClearSample catalogue"}
      className="flex items-center gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
    >
      <LogoMark />
      <span className="text-display text-2xl leading-none tracking-wide">ClearSample.</span>
    </NextLink>
  );
}
