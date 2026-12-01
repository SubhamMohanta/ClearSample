/**
 * The app's loading indicator: five chunky equalizer bars that jump between
 * levels, with an uppercase monospace label underneath.
 *
 * Variants
 *   inline      bars and label side by side, no frame. For buttons and cells.
 *   card        a bordered box with a hard shadow. For a section of a page.
 *   fullscreen  the card centred in the whole viewport. For route loading.
 *
 * Accessibility
 *   - role="status" + aria-live="polite": screen readers announce the label
 *     without interrupting. aria-busy marks the region as still loading.
 *   - The bars are decorative (aria-hidden); the label carries the meaning.
 *   - With "reduce motion" switched on, the bars stand still at fixed
 *     heights and only fade gently (see .brut-loader rules in globals.css).
 *   - The label uses the theme's foreground colour on its surface, far above
 *     the 4.5:1 contrast minimum in both themes.
 *
 * All styling is CSS driven by the theme class on <html>, and the component
 * holds no state, so it renders identically on the server and in the browser
 * (no hydration mismatch when the theme differs).
 */

type LoaderSize = "sm" | "md" | "lg";
type LoaderVariant = "inline" | "card" | "fullscreen";

type BrutalistLoaderProps = {
  /** Shown in uppercase beneath (or beside) the bars. */
  label?: string;
  size?: LoaderSize;
  variant?: LoaderVariant;
  className?: string;
};

const BAR_COUNT = 5;

const LABEL_SIZE: Record<LoaderSize, string> = {
  sm: "text-[0.6875rem]",
  md: "text-xs",
  lg: "text-sm",
};

function Bars({ size }: { size: LoaderSize }) {
  return (
    <span aria-hidden="true" className={`brut-loader__bars brut-loader__bars--${size}`}>
      {Array.from({ length: BAR_COUNT }, (_, index) => (
        <span key={index} className="brut-loader__bar" />
      ))}
    </span>
  );
}

export function BrutalistLoader({
  label = "LOADING...",
  size = "md",
  variant = "card",
  className = "",
}: BrutalistLoaderProps) {
  const labelClass = `font-data font-bold tracking-wider uppercase text-foreground ${LABEL_SIZE[size]}`;

  if (variant === "inline") {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-busy="true"
        className={`brut-loader inline-flex items-center gap-2.5 ${className}`}
      >
        <Bars size={size} />
        {/* Inherits the colour of its container, e.g. a button that inverts on hover. */}
        <span className={`font-data font-bold tracking-wider uppercase ${LABEL_SIZE[size]}`}>{label}</span>
      </span>
    );
  }

  const card = (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`brut-loader brut-loader--card inline-flex flex-col items-center gap-4 border-2 border-ink bg-surface ${
        size === "sm" ? "px-5 py-4" : size === "lg" ? "px-10 py-8" : "px-8 py-6"
      } ${variant === "card" ? className : ""}`}
    >
      <Bars size={size} />
      <p className={labelClass}>{label}</p>
    </div>
  );

  if (variant === "fullscreen") {
    return (
      <div className={`flex min-h-dvh items-center justify-center bg-background p-6 ${className}`}>{card}</div>
    );
  }

  return card;
}
