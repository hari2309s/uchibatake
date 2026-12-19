"use client";

import { cn } from "@/components/ui/cn";

/*
 * The welcome page's ink drawings, drawn in code: no illustrator, no stock art. Each is a list of brush
 * strokes laid down one after another, in the app's brush (the #sumi filter, globals.css .ink), so the
 * lines come out uneven like a brush, not a vector pen.
 */

/** One brush stroke: its path, and its weight (stroke width). */
export type Stroke = readonly [d: string, w?: number];

/**
 * An ink drawing.
 * - "scroll": each stroke is drawn as the drawing scrolls through the screen (a CSS scroll-driven animation;
 *   where that isn't supported, it draws once, stroke by stroke, as it comes into view). globals.css [data-scrub].
 * - "load": drawn once, stroke by stroke, when the page opens (the hero; the page's [data-draw]).
 * With reduced motion, it's simply there, whole.
 */
export function InkDrawing({ label, viewBox, strokes, mode = "scroll", className }: { label: string; viewBox: string; strokes: readonly Stroke[]; mode?: "scroll" | "load"; className?: string }) {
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
          {...(mode === "load" ? { "data-draw": "", style: { "--delay": `${200 + i * 85}ms` } as React.CSSProperties } : { style: { "--k": n > 1 ? i / (n - 1) : 0 } as React.CSSProperties })}
        />
      ))}
    </svg>
  );
}

/** The hero: a planter hung on a balcony rail, with kale, chives and basil, a watering can, the sun. */
export const BALCONY: readonly Stroke[] = [
  // The rail and the floor, behind.
  ["M12 168 C 110 165, 250 171, 388 166", 2.2],
  ["M12 300 C 140 302, 260 298, 388 301", 1.8],
  ["M40 170 L41 298", 1.4],
  ["M96 206 L96 299", 1.4],
  ["M152 206 L153 299", 1.4],
  ["M208 206 L207 300", 1.4],
  ["M264 206 L265 300", 1.4],
  ["M320 206 L320 252", 1.4],
  ["M370 168 L370 250", 1.4],
  // The planter.
  ["M60 122 C 150 119, 260 124, 344 121", 2.4],
  ["M66 124 L72 204 C 150 207, 250 207, 334 203 L 338 124", 2.2],
  ["M100 160 L150 161", 1],
  ["M210 178 L270 177", 1],
  ["M70 124 C 100 116, 130 128, 160 120 S 220 126, 250 119 S 310 125, 336 120", 1.4],
  // Kale.
  ["M118 121 C 116 100, 112 80, 104 58", 1.8],
  ["M116 104 C 96 98, 82 84, 78 66 C 92 70, 104 80, 112 96", 1.6],
  ["M110 82 C 96 72, 92 56, 96 38 C 106 48, 110 62, 108 78", 1.6],
  ["M120 100 C 136 90, 150 76, 152 58 C 140 62, 128 74, 122 92", 1.6],
  ["M108 90 L94 80", 1],
  ["M124 88 L140 72", 1],
  // Chives, one in flower.
  ["M196 120 C 194 96, 190 76, 186 52", 1.4],
  ["M200 120 C 198 100, 198 84, 200 66", 1.4],
  ["M204 120 C 204 94, 206 72, 210 46", 1.4],
  ["M212 120 C 214 98, 220 80, 228 60", 1.4],
  ["M210 46 C 205 40, 214 34, 216 42 C 218 48, 210 50, 210 46", 1.6],
  // Basil.
  ["M290 120 C 290 104, 288 92, 290 78", 1.6],
  ["M290 104 C 276 104, 266 96, 266 88 C 278 88, 288 96, 290 104", 1.5],
  ["M290 100 C 304 98, 314 90, 314 82 C 302 82, 292 90, 290 100", 1.5],
  ["M290 84 C 280 80, 276 70, 280 62 C 288 66, 292 74, 290 84", 1.5],
  ["M291 82 C 300 76, 306 68, 304 60 C 296 62, 290 72, 291 82", 1.5],
  // The watering can on the floor.
  ["M318 298 L322 258 C 340 254, 362 254, 378 258 L381 298 C 360 300, 340 300, 318 298", 2],
  ["M322 270 C 306 264, 296 252, 288 236", 1.8],
  ["M282 232 L294 241", 2.6],
  ["M346 256 C 344 236, 372 234, 372 256", 1.8],
  // The sun, an open ring.
  ["M362 44 A 16 16 0 1 1 347 58", 1.8],
];

/** Nothing growing yet: a pot with a seedling on a windowsill at night, a seed packet beside it. */
export const WINDOWSILL: readonly Stroke[] = [
  ["M40 14 L40 168", 1.8],
  ["M40 14 C 110 12, 180 15, 240 13", 1.8],
  ["M240 13 L242 168", 1.8],
  ["M140 14 L141 168", 1.4],
  ["M40 92 C 110 94, 180 91, 241 93", 1.4],
  ["M196 40 C 184 44, 182 62, 196 68 C 186 70, 174 60, 176 48 C 178 40, 188 36, 196 40", 1.4],
  ["M84 50 L84 58 M80 54 L88 54", 1.2],
  ["M110 34 L110 40 M107 37 L113 37", 1.2],
  ["M20 170 C 110 167, 190 172, 262 168", 2.2],
  ["M24 182 C 110 184, 190 180, 258 183", 1.4],
  ["M110 168 L104 130 C 124 128, 150 128, 170 130 L164 168", 2],
  ["M100 130 C 124 125, 150 125, 174 130", 2.2],
  ["M137 128 C 137 116, 136 108, 138 98", 1.6],
  ["M138 104 C 128 102, 120 94, 120 86 C 130 88, 136 96, 138 104", 1.5],
  ["M138 100 C 148 96, 156 88, 156 80 C 146 82, 140 90, 138 100", 1.5],
  ["M158 128 L160 104", 1.2],
  ["M153 104 L167 104 L167 94 L153 94 L153 104", 1.3],
  ["M66 168 L76 132 L98 136 L90 170", 1.4],
  ["M80 150 C 82 146, 86 148, 84 152", 1.2],
];

/** The kitchen list: a colander of what's ready at home, a courgette across its rim. */
export const COLANDER: readonly Stroke[] = [
  ["M40 92 C 60 80, 240 80, 260 92 C 240 104, 60 104, 40 92", 2.2],
  ["M44 96 C 56 160, 100 186, 150 186 C 200 186, 244 160, 256 96", 2.2],
  ["M118 186 L112 200 C 140 204, 160 204, 188 200 L182 186", 1.8],
  ["M40 92 C 26 92, 22 82, 32 78", 2],
  ["M260 92 C 274 92, 278 82, 268 78", 2],
  ["M90 130 l2 0 M110 136 l2 0 M130 140 l2 0 M150 141 l2 0 M170 140 l2 0 M190 136 l2 0 M210 130 l2 0", 3.2],
  ["M100 152 l2 0 M120 158 l2 0 M140 161 l2 0 M160 161 l2 0 M180 158 l2 0 M200 152 l2 0", 3.2],
  ["M120 86 C 118 64, 112 46, 104 30", 1.4],
  ["M128 86 C 130 62, 134 44, 142 26", 1.4],
  ["M136 86 C 140 68, 150 54, 162 44", 1.4],
  ["M80 86 C 76 70, 98 66, 102 80", 1.6],
  ["M86 70 L90 64 L94 70", 1.2],
  ["M170 88 C 168 66, 184 50, 206 46 C 204 60, 196 74, 182 88", 1.6],
  ["M178 84 C 184 72, 192 62, 200 54", 1],
  ["M196 92 C 210 70, 248 60, 270 66 C 274 72, 262 80, 210 98", 1.8],
  ["M270 66 L278 60", 2.2],
];

/** Grow all year: a cold frame on a frosty night, its lid propped, lettuces inside, a moon. */
export const COLD_FRAME: readonly Stroke[] = [
  ["M10 176 C 100 174, 200 178, 290 175", 1.8],
  ["M48 176 L48 120 C 120 124, 180 130, 252 140 L252 176", 2],
  ["M48 120 L244 102", 2],
  ["M236 104 L246 140", 1.6],
  ["M100 112 L130 108", 1],
  ["M150 106 L172 103", 1],
  ["M90 150 C 84 140, 96 134, 100 144 C 104 134, 116 140, 108 152", 1.4],
  ["M150 156 C 144 146, 156 140, 160 150 C 164 140, 176 146, 168 158", 1.4],
  ["M200 160 C 196 150, 206 146, 210 156 C 214 148, 222 152, 218 162", 1.4],
  ["M256 34 C 244 38, 242 56, 256 62 C 246 64, 234 54, 236 42 C 238 34, 248 30, 256 34", 1.6],
  ["M60 40 L60 52 M54 46 L66 46 M56 42 L64 50 M64 42 L56 50", 1.2],
  ["M120 26 L120 34 M116 30 L124 30", 1.2],
  ["M180 50 L180 58 M176 54 L184 54", 1.2],
];

/** The last word: one pot, one seedling. */
export const ONE_POT: readonly Stroke[] = [
  ["M38 108 L32 70 C 50 68, 70 68, 88 70 L82 108 C 66 110, 54 110, 38 108", 2.2],
  ["M28 70 C 50 64, 70 64, 92 70", 2.4],
  ["M36 73 C 50 77, 70 77, 84 73", 1.2],
  ["M60 72 C 60 60, 58 52, 61 42", 1.8],
  ["M61 52 C 50 50, 42 42, 42 34 C 52 36, 59 44, 61 52", 1.6],
  ["M61 48 C 72 44, 80 36, 80 28 C 70 30, 63 38, 61 48", 1.6],
];

/** Before a town is typed: a weather vane on a roof. */
export const VANE: readonly Stroke[] = [
  ["M8 104 L66 62 L124 104", 1.7],
  ["M66 62 L66 18", 1.7],
  ["M48 30 L66 30 L84 30", 1.7],
  ["M84 30 L76 24 M84 30 L76 36", 1.7],
  ["M48 30 C 44 26, 42 24, 40 22 M48 30 C 44 34, 42 36, 40 38", 1.7],
  ["M58 44 L74 44 M66 38 L66 50", 1.2],
  ["M92 16 C 98 14, 104 16, 110 14", 1.2],
  ["M18 22 C 24 20, 28 24, 34 22", 1.2],
];

/** Wherever you live: the five kinds of space, small. */
export const PLACES: Record<"balcony" | "windowsill" | "rack" | "backyard" | "greenhouse", readonly Stroke[]> = {
  balcony: [
    ["M10 40 L110 40"],
    ["M10 80 L110 80"],
    ["M25 40 L25 80 M45 40 L45 80 M65 40 L65 80 M85 40 L85 80"],
    ["M30 26 L48 26 L48 40 L30 40 Z"],
    ["M70 24 L90 24 L90 40 L70 40 Z"],
    ["M39 26 C36 16 32 14 30 12 M39 26 C42 16 46 14 48 12"],
    ["M80 24 C80 16 76 12 74 10 M80 24 C82 14 86 12 88 10"],
  ],
  windowsill: [
    ["M22 8 L98 8 L98 68 L22 68 Z"],
    ["M60 8 L60 68"],
    ["M22 38 L98 38"],
    ["M12 72 L108 72"],
    ["M48 56 L70 56 L70 72 L48 72 Z"],
    ["M59 56 C56 46 52 44 50 42 M59 56 C62 46 66 44 68 42"],
  ],
  rack: [
    ["M30 6 L30 84"],
    ["M90 6 L90 84"],
    ["M30 28 L90 28 M30 52 L90 52 M30 76 L90 76"],
    ["M42 28 C42 20 46 18 48 16 M60 28 C60 20 64 18 66 16 M78 28 C78 20 82 18 84 16"],
    ["M44 52 C44 44 48 42 50 40 M64 52 C64 44 68 42 70 40"],
  ],
  backyard: [
    ["M8 70 L112 70"],
    ["M24 70 C24 56 18 50 14 48 M24 70 C24 56 30 50 34 48"],
    ["M54 70 C54 50 46 44 42 42 M54 70 C54 50 62 44 66 42"],
    ["M86 70 C86 56 80 50 76 48 M86 70 C86 56 92 50 96 48"],
    ["M8 80 L18 80 M26 80 L36 80 M44 80 L54 80 M62 80 L72 80 M80 80 L90 80 M98 80 L108 80"],
  ],
  greenhouse: [
    ["M20 80 L20 40 L90 16 L100 16 L100 80"],
    ["M12 80 L108 80"],
    ["M45 32 L45 80 M70 23 L70 80"],
    ["M20 56 L100 56"],
  ],
};
