import { cn } from "./cn";

/*
 * Ink drawings, drawn in code: no illustrator, no stock art. Each is a list of brush strokes laid down one
 * after another, in the app's brush (the #sumi filter, globals.css .ink: any svg labelled "Ink drawing…"),
 * so the lines come out uneven like a brush, not a vector pen. The welcome page's drawings are in
 * landing/drawings.tsx, the empty screens' in ui/empty-drawings.ts.
 */

/** One brush stroke: its path, and its weight (stroke width). */
export type Stroke = readonly [d: string, w?: number];

/**
 * An ink drawing, drawn stroke by stroke.
 * - "now": as the screen appears (the app's .draw; empty screens).
 * - "scroll": as it scrolls through the screen (the welcome page; globals.css [data-scrub]).
 * - "load": once, when it first comes into view (the welcome page's hero; its [data-draw]).
 * With reduced motion, it's simply there, whole (or fades in).
 */
export function InkDrawing({ label, viewBox, strokes, mode = "now", className }: { label: string; viewBox: string; strokes: readonly Stroke[]; mode?: "now" | "scroll" | "load"; className?: string }) {
  const n = strokes.length;
  return (
    <svg
      viewBox={viewBox}
      role="img"
      aria-label={`Ink drawing of ${label}`}
      data-scrub={mode === "scroll" ? "" : undefined}
      className={cn("block h-auto w-full", className)}
      fill="none"
      stroke="var(--ink)"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {strokes.map(([d, w = 1.6], i) => (
        <path
          key={i}
          d={d}
          strokeWidth={w}
          pathLength={1}
          {...(mode === "load"
            ? { "data-draw": "", style: { "--delay": `${200 + i * 85}ms` } as React.CSSProperties }
            : mode === "now"
              ? { className: "draw", style: { animationDelay: `${150 + i * 110}ms` } }
              : { style: { "--k": n > 1 ? i / (n - 1) : 0 } as React.CSSProperties })}
        />
      ))}
    </svg>
  );
}
