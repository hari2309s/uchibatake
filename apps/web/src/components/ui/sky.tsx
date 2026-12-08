import { skyOf } from "@uchibatake/core/forecast";
import { useId } from "react";

/*
 * The sky, drawn in ink and always quietly moving: the sun's rays turn, the moon rocks,
 * clouds drift, rain and snow fall, fog slides, and a storm flickers now and then. The
 * motion is in globals.css (.sky-*); with reduced motion nothing moves, rain, snow and
 * lightning just breathe softly. `phase` sets each drawing a little apart from its neighbours,
 * so a row of days doesn't move in step.
 */

const line = { fill: "none", stroke: "var(--ink)", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, vectorEffect: "non-scaling-stroke" as const };

/** A cloud, its bottom edge at y=34. What's behind a cloud is cut away by a mask (no fill, so any paper shows through). */
const CLOUD = "M14 34h20a7 7 0 0 0 0-14a10 10 0 0 0-19-2a8 8 0 0 0-1 16Z";

function Sun({ cx = 24, cy = 24, r = 8 }: { cx?: number; cy?: number; r?: number }) {
  return (
    <g>
      <g className="sky-rays">
        {Array.from({ length: 8 }, (_, k) => {
          const a = (k * Math.PI) / 4;
          return <line key={k} x1={cx + Math.cos(a) * (r + 4)} y1={cy + Math.sin(a) * (r + 4)} x2={cx + Math.cos(a) * (r + 7.5)} y2={cy + Math.sin(a) * (r + 7.5)} {...line} />;
        })}
      </g>
      <circle className="sky-breathe" cx={cx} cy={cy} r={r} {...line} />
    </g>
  );
}

function Moon({ x = 0, y = 0, s = 1 }: { x?: number; y?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="sky-moon">
        <path d="M33 31A14 14 0 0 1 19 10a14 14 0 1 0 14 21Z" {...line} />
      </g>
    </g>
  );
}

function Cloud({ y = 0 }: { y?: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <g className="sky-drift">
        <path d={CLOUD} {...line} />
      </g>
    </g>
  );
}

/** Hides what's behind a cloud at `y` (drifting with it), leaving a little gap round its edge. */
function Behind({ id, y, children }: { id: string; y: number; children: React.ReactNode }) {
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x="-8" y="-8" width="64" height="64">
        <rect x="-8" y="-8" width="64" height="64" fill="white" />
        <g transform={`translate(0 ${y})`}>
          <g className="sky-drift">
            <path d={CLOUD} fill="black" stroke="black" strokeWidth={4} strokeLinejoin="round" />
          </g>
        </g>
      </mask>
      <g mask={`url(#${id})`}>{children}</g>
    </>
  );
}

/** Falling things under a raised cloud: short strokes for rain, dots for snow. */
function Fall({ kind }: { kind: "drizzle" | "rain" | "snow" }) {
  const xs = kind === "rain" ? [15, 21, 27, 33] : [17, 24, 31];
  return (
    <g>
      {xs.map((x, i) => (
        <g key={x} className={kind === "snow" ? "sky-snow" : "sky-rain"} style={{ animationDelay: `calc(var(--ph) - ${(i * (kind === "snow" ? 1.2 : 0.37)).toFixed(2)}s)` }}>
          {kind === "snow" ? <circle cx={x} cy={33} r={1.7} fill="var(--ink)" /> : <line x1={x} y1={31} x2={x - (kind === "rain" ? 2 : 1)} y2={kind === "rain" ? 37 : 34} {...line} />}
        </g>
      ))}
    </g>
  );
}

export function Sky({ code, isDay = true, size = 28, phase = 0, label }: { code: number; isDay?: boolean; size?: number; phase?: number; label?: string }) {
  const kind = skyOf(code, isDay);
  const mask = `sky-${useId().replace(/:/g, "")}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className="sky block flex-none overflow-visible"
      style={{ "--ph": `${-phase * 0.9}s` } as React.CSSProperties}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {kind === "sun" ? <Sun /> : null}
      {kind === "moon" ? <Moon x={1} y={2} /> : null}
      {kind === "some-sun" ? (
        <>
          <Behind id={mask} y={6}>
            <Sun cx={18} cy={17} r={6} />
          </Behind>
          <Cloud y={6} />
        </>
      ) : null}
      {kind === "some-moon" ? (
        <>
          <Behind id={mask} y={6}>
            <Moon x={-6} y={-3} s={0.85} />
          </Behind>
          <Cloud y={6} />
        </>
      ) : null}
      {kind === "cloud" ? (
        <>
          <Behind id={mask} y={5}>
            <g transform="translate(9 -7) scale(0.7)" opacity={0.75}>
              <g className="sky-drift sky-drift-back">
                <path d={CLOUD} {...line} />
              </g>
            </g>
          </Behind>
          <Cloud y={5} />
        </>
      ) : null}
      {kind === "fog" ? (
        <g>
          {[
            [9, 39, 16],
            [13, 35, 24],
            [7, 33, 32],
          ].map(([a, b, y], i) => (
            <g key={y} className="sky-fog" style={{ animationDelay: `calc(var(--ph) - ${i * 1.6}s)` }}>
              <line x1={a} y1={y} x2={b} y2={y} {...line} />
            </g>
          ))}
        </g>
      ) : null}
      {kind === "drizzle" || kind === "rain" || kind === "snow" ? (
        <>
          <Fall kind={kind} />
          <Cloud y={-6} />
        </>
      ) : null}
      {kind === "storm" ? (
        <>
          <g className="sky-bolt">
            <path d="M25 29l-4.5 7h6l-4.5 8" {...line} />
          </g>
          <Cloud y={-6} />
        </>
      ) : null}
    </svg>
  );
}
