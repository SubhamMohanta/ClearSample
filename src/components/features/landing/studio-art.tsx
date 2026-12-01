import type { ReactNode } from "react";

/*
 * Original neo-brutalist illustrations of studio gear for the hero slideshow.
 *
 * One visual recipe throughout: a flat colour field, white objects with thick
 * ink outlines, a hard offset shadow, and a few solid accents. Colours are
 * fixed (not theme tokens) so the artwork looks the same in light and dark.
 * Being inline SVG, they are sharp at any size and need no image files.
 */

const INK = "#0a0a0a";
const WHITE = "#ffffff";
const YELLOW = "#ffd500";
const RED = "#ff4a2b";
const BLUE = "#3d5afe";
const MINT = "#3ddc97";
const PINK = "#ff8fcf";

const STROKE = { stroke: INK, strokeWidth: 6, strokeLinejoin: "miter" } as const;
/** How far the hard shadow sits from its object. */
const DROP = 14;

type ArtProps = {
  /** Described to screen readers when the slide is showing; hidden otherwise. */
  label: string;
  isActive: boolean;
  className?: string;
};

function Canvas({
  background,
  label,
  isActive,
  className,
  children,
}: ArtProps & { background: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 600 680"
      preserveAspectRatio="xMidYMid slice"
      role={isActive ? "img" : undefined}
      aria-label={isActive ? label : undefined}
      aria-hidden={isActive ? undefined : true}
      className={className}
    >
      <rect width="600" height="680" fill={background} />
      {children}
    </svg>
  );
}

/** A white outlined box with its hard shadow. */
function Slab({ x, y, width, height, fill = WHITE }: { x: number; y: number; width: number; height: number; fill?: string }) {
  return (
    <>
      <rect x={x + DROP} y={y + DROP} width={width} height={height} fill={INK} />
      <rect x={x} y={y} width={width} height={height} fill={fill} {...STROKE} />
    </>
  );
}

export function TurntableArt(props: ArtProps) {
  return (
    <Canvas background={YELLOW} {...props}>
      <Slab x={120} y={200} width={360} height={280} />
      {/* Platter and record */}
      <circle cx={270} cy={340} r={104} fill={INK} />
      <circle cx={270} cy={340} r={74} fill="none" stroke={WHITE} strokeWidth={2} />
      <circle cx={270} cy={340} r={56} fill="none" stroke={WHITE} strokeWidth={2} />
      <circle cx={270} cy={340} r={34} fill={RED} {...STROKE} />
      <circle cx={270} cy={340} r={6} fill={WHITE} />
      {/* Tonearm */}
      <line x1={426} y1={250} x2={346} y2={352} stroke={INK} strokeWidth={10} />
      <rect x={326} y={340} width={34} height={22} fill={BLUE} {...STROKE} transform="rotate(38 343 351)" />
      <circle cx={426} cy={250} r={20} fill={BLUE} {...STROKE} />
      {/* Controls */}
      <rect x={406} y={410} width={44} height={22} fill={RED} {...STROKE} />
      <circle cx={428} cy={380} r={8} fill={INK} />
    </Canvas>
  );
}

export function MonitorArt(props: ArtProps) {
  return (
    <Canvas background={BLUE} {...props}>
      <Slab x={185} y={150} width={230} height={380} />
      {/* Tweeter */}
      <circle cx={300} cy={236} r={36} fill={YELLOW} {...STROKE} />
      <circle cx={300} cy={236} r={10} fill={INK} />
      {/* Woofer */}
      <circle cx={300} cy={388} r={84} fill={INK} />
      <circle cx={300} cy={388} r={46} fill={RED} {...STROKE} />
      <circle cx={300} cy={388} r={14} fill={WHITE} {...STROKE} />
      {/* Port and power light */}
      <rect x={270} y={492} width={60} height={14} fill={INK} />
      <circle cx={386} cy={180} r={7} fill={MINT} stroke={INK} strokeWidth={4} />
    </Canvas>
  );
}

const FADERS = [
  { x: 172, knobY: 330, fill: YELLOW },
  { x: 236, knobY: 392, fill: INK },
  { x: 300, knobY: 300, fill: BLUE },
  { x: 364, knobY: 420, fill: YELLOW },
  { x: 428, knobY: 352, fill: INK },
];

export function MixerArt(props: ArtProps) {
  return (
    <Canvas background={RED} {...props}>
      <Slab x={120} y={170} width={360} height={340} />
      {FADERS.map((fader) => (
        <g key={fader.x}>
          {/* Rotary knob */}
          <circle cx={fader.x} cy={222} r={18} fill={WHITE} {...STROKE} />
          <line x1={fader.x} y1={222} x2={fader.x + 9} y2={209} stroke={INK} strokeWidth={5} />
          {/* Fader track and cap */}
          <line x1={fader.x} y1={278} x2={fader.x} y2={470} stroke={INK} strokeWidth={6} />
          <rect x={fader.x - 22} y={fader.knobY} width={44} height={26} fill={fader.fill} {...STROKE} />
        </g>
      ))}
    </Canvas>
  );
}

const PAD_FILLS = [WHITE, YELLOW, WHITE, RED, WHITE, BLUE, YELLOW, WHITE, INK];

export function SamplerArt(props: ArtProps) {
  return (
    <Canvas background={MINT} {...props}>
      <Slab x={130} y={150} width={340} height={390} />
      {/* Display */}
      <rect x={158} y={178} width={200} height={50} fill={INK} />
      <polyline
        points="170,203 190,203 200,188 212,218 224,194 236,212 248,203 346,203"
        fill="none"
        stroke={MINT}
        strokeWidth={4}
      />
      <circle cx={416} cy={203} r={24} fill={PINK} {...STROKE} />
      <line x1={416} y1={203} x2={428} y2={188} stroke={INK} strokeWidth={5} />
      {/* 3 × 3 pads */}
      {PAD_FILLS.map((fill, index) => (
        <rect
          key={index}
          x={158 + (index % 3) * 98}
          y={254 + Math.floor(index / 3) * 90}
          width={86}
          height={78}
          fill={fill}
          {...STROKE}
        />
      ))}
    </Canvas>
  );
}
