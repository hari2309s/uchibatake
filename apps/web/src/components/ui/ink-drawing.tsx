"use client";

import { useEffect, useRef, useState } from "react";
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
 * True once the drawing is a quarter in view (then it stays true). Without IntersectionObserver the page
 * never hides the drawings (.lp-js isn't set), so they're simply there, whole.
 */
function useInView(on: boolean): [React.RefObject<SVGSVGElement | null>, boolean] {
  const ref = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [on]);
  return [ref, seen];
}

/**
 * An ink drawing, drawn stroke by stroke.
 * - "now": as the screen appears (the app's .draw; empty screens).
 * - "view": once, smoothly, when it comes into view; each drawing watches for itself, so one that appears
 *   later (a section rendered after the page) is drawn too (the welcome page; globals.css svg[data-ink]).
 * With reduced motion, it's simply there, whole.
 */
export function InkDrawing({ label, viewBox, strokes, mode = "now", className }: { label: string; viewBox: string; strokes: readonly Stroke[]; mode?: "now" | "view"; className?: string }) {
  const n = strokes.length;
  const [ref, seen] = useInView(mode === "view");
  // The whole drawing takes about the same time however many strokes it has: each starts a beat after the last.
  const step = mode === "view" ? Math.min(120, Math.max(55, 1500 / Math.max(n, 1))) : 110;
  return (
    <svg
      ref={ref}
      viewBox={viewBox}
      role="img"
      aria-label={`Ink drawing of ${label}`}
      data-ink={mode === "view" ? "" : undefined}
      className={cn("block h-auto w-full", mode === "view" && seen && "in", className)}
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
          {...(mode === "view" ? { style: { "--delay": `${120 + i * step}ms` } as React.CSSProperties } : { className: "draw", style: { animationDelay: `${150 + i * 110}ms` } })}
        />
      ))}
    </svg>
  );
}
