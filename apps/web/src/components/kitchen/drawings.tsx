/*
 * The kitchen list's ink drawings (Kitchen canvas, "Ink drawings and seals"): brush-pen lines of
 * uneven weight, in currentColor so they follow the theme. Decorative: hidden from screen readers.
 */

const line = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Sized by width (height follows), or by height (width follows), e.g. to fit the room left on a screen. */
type Size = { width?: number | string; height?: string; className?: string; draw?: boolean };
const sized = (width: number | string, height?: string) => (height ? { height, width: "auto" } : { width, height: "auto" });

/** A drawing's strokes, drawn one after another as the screen appears (the app's .draw), when asked. */
function Strokes({ draw, strokes }: { draw?: boolean; strokes: readonly (readonly [d: string, w: string])[] }) {
  return strokes.map(([d, w], i) => <path key={i} d={d} strokeWidth={w} {...(draw ? { pathLength: 1, className: "draw", style: { animationDelay: `${150 + i * 110}ms` } } : {})} />);
}

const BAG = [
  ["M22 52 C 20 80, 18 108, 20 129", "2.6"],
  ["M20 130 C 48 133, 76 131, 100 128", "1.8"],
  ["M98 52 C 101 84, 102 108, 100 127", "2.0"],
  ["M21 51 C 48 48, 75 49, 99 50", "1.3"],
  ["M36 52 C 33 25, 55 21, 54 51", "1.5"],
  ["M65 52 C 62 22, 89 25, 85 51", "2.1"],
  ["M29 63 C 44 67, 59 65, 71 60", "1.0"],
  ["M27 118 C 31 121, 36 121, 40 119", "0.9"],
  ["M72 51 C 76 37, 82 24, 93 9", "1.7"],
  ["M79 51 C 83 39, 89 27, 101 15", "1.2"],
  ["M93 9 C 97 6, 102 9, 101 15", "1.1"],
  ["M84 30 C 88 28, 92 30, 94 26", "0.9"],
] as const;

/** cloth-bag.svg: spring and summer's empty list, and the shop (K03, K07). `draw`: drawn in, stroke by stroke. */
export function ClothBag({ width = 64, height, className, draw }: Size) {
  return (
    <svg aria-hidden viewBox="0 0 120 140" style={sized(width, height)} className={className} {...line}>
      <Strokes draw={draw} strokes={BAG} />
    </svg>
  );
}

const COLANDER = [
  ["M70 13 C 70 22, 71 28, 67 32 C 63 36, 58 33, 60 28", "2.2"],
  ["M57 63 C 54 46, 60 35, 66 33", "1.6"],
  ["M68 33 C 76 36, 84 47, 82 63", "2.1"],
  ["M26 66 C 32 58, 108 58, 114 66", "1.1"],
  ["M25 67 C 34 77, 106 78, 115 67", "2.3"],
  ["M28 70 C 31 104, 50 123, 70 124", "2.6"],
  ["M70 124 C 91 123, 109 104, 112 70", "1.6"],
  ["M53 123 L 51 136", "1.8"],
  ["M88 123 L 90 136", "1.4"],
  ["M47 137 C 60 140, 80 140, 94 137", "1.5"],
] as const;

/** colander-on-hook.svg: late autumn and winter's empty list (K07). `draw`: drawn in, then its holes. */
export function Colander({ width = 150, height, className, draw }: Size) {
  return (
    <svg aria-hidden viewBox="0 0 140 160" style={sized(width, height)} className={className} {...line}>
      <circle cx="70" cy="10" r="3.2" fill="currentColor" stroke="none" className={draw ? "fade-in" : undefined} />
      <Strokes draw={draw} strokes={COLANDER} />
      {/* The holes, once the bowl is drawn. */}
      <g fill="currentColor" stroke="none" className={draw ? "fade-in" : undefined} style={draw ? { animationDelay: `${150 + COLANDER.length * 110}ms` } : undefined}>
        {[
          [44, 88, 1.5], [56, 90, 1.7], [70, 91, 1.5], [84, 90, 1.8], [96, 88, 1.4],
          [50, 102, 1.6], [63, 104, 1.4], [77, 104, 1.7], [90, 102, 1.5],
          [58, 115, 1.4], [70, 116, 1.6], [82, 115, 1.3],
        ].map(([cx, cy, r]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
        ))}
      </g>
    </svg>
  );
}

/** kitchen-scissors.svg: the list's own mark (K01). */
export function Scissors({ width = 64, className }: { width?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 150 80" style={{ width, height: "auto" }} className={className} {...line}>
      <path d="M13 24 C 12 11, 43 9, 46 23" strokeWidth="2.4" />
      <path d="M46 23 C 48 36, 17 39, 13 25" strokeWidth="1.5" />
      <path d="M11 57 C 9 45, 41 43, 46 55" strokeWidth="1.6" />
      <path d="M46 55 C 48 68, 15 71, 11 58" strokeWidth="2.5" />
      <path d="M47 22 C 58 30, 65 36, 71 39 C 95 46, 120 51, 142 54" strokeWidth="2.0" />
      <path d="M48 29 C 60 35, 70 42, 142 54" strokeWidth="1.1" />
      <path d="M47 57 C 58 50, 65 44, 71 41 C 95 34, 120 29, 142 26" strokeWidth="2.3" />
      <path d="M48 51 C 60 45, 70 38, 142 26" strokeWidth="1.0" />
      <circle cx="70" cy="40" r="2.6" strokeWidth="1.4" />
    </svg>
  );
}

/** brush-strike.svg: one stroke through a ticked word (K03); drawn left to right (Brush tick, 260 ms). */
export function BrushStrike() {
  return (
    <svg aria-hidden viewBox="0 0 120 16" preserveAspectRatio="none" fill="currentColor" className="brush-strike pointer-events-none absolute -left-1.5 top-[calc(50%-3px)] h-2.5 w-[calc(100%+12px)]">
      <path d="M2 8.6 C 20 6.8, 44 6.2, 70 6.6 C 92 6.9, 108 6.4, 118 7.4 C 119.6 8.2, 119.2 9.6, 117 10.1 C 96 10.6, 70 10.4, 46 11.2 C 30 11.7, 14 12.4, 3.4 12.6 C 1 12.4, 0.2 9.6, 2 8.6 Z" />
    </svg>
  );
}

/** The ink line down the margin past a recipe's shop rows once they're on the list (K06; Ink line, 1200 ms). */
export function InkLine() {
  return (
    <svg aria-hidden viewBox="0 0 16 300" preserveAspectRatio="none" className="pointer-events-none absolute -left-7 top-2.5 h-[calc(100%-22px)] w-4 text-ink">
      <path className="ink-line" pathLength={100} d="M9 2 C 6 60, 11 120, 8 180 C 6 230, 10 262, 9 284 C 9 292, 12 297, 16 298" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** chives-bunch.svg, as a count: one stem per thing to pick, so a child can count them (K10). Up to 10. */
export function CountStems({ n, scale = 1, className }: { n: number; scale?: number; className?: string }) {
  const stems = Array.from({ length: Math.min(n, 10) }, (_, i) => i);
  const w = stems.length * 16 + 8;
  // Larger for a child who counts rather than reads; never wider than its row (no sideways scroll).
  return (
    <svg aria-hidden viewBox={`0 0 ${w} 64`} style={{ width: w * scale, maxWidth: "100%", height: "auto" }} className={className} {...line}>
      {stems.map((i) => {
        const x = 10 + i * 16;
        const lean = i % 2 ? 3 : -2;
        return (
          <g key={i}>
            <path d={`M${x} 60 C ${x + lean / 2} 42, ${x + lean} 24, ${x + lean} 8`} strokeWidth={i % 3 ? 1.6 : 2.2} />
            <path d={`M${x + lean} 8 C ${x + lean + 1} 5, ${x + lean + 2} 5, ${x + lean + 2} 7`} strokeWidth="1" />
          </g>
        );
      })}
    </svg>
  );
}

/** A count drawn as ink rings, for crops picked as fruit or heads rather than stems (K10). Up to 10. */
export function CountDots({ n, scale = 1, className }: { n: number; scale?: number; className?: string }) {
  const dots = Array.from({ length: Math.min(n, 10) }, (_, i) => i);
  const w = dots.length * 20 + 6;
  return (
    <svg aria-hidden viewBox={`0 0 ${w} 30`} style={{ width: w * scale, maxWidth: "100%", height: "auto" }} className={className} {...line}>
      {dots.map((i) => (
        // Slightly uneven, as a brush draws them.
        <circle key={i} cx={13 + i * 20} cy={15 + (i % 2 ? 1 : -1)} r={i % 3 ? 7 : 7.6} strokeWidth={i % 2 ? 1.6 : 2.1} />
      ))}
    </svg>
  );
}
