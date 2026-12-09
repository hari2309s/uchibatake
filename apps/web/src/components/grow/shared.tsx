"use client";

import { cropById, isSourced, MILD_WINTER_C, type Protection, type ProtectionId } from "@uchibatake/content";
import { cn } from "@/components/ui/cn";
import { hotSummer, type YearPlan } from "@uchibatake/core/microclimate";
import { placeOf } from "@/lib/place-climate";
import { listWords } from "@uchibatake/core/words";

/*
 * Microclimates without sensors (MC01–MC07a, MC12–MC14). Words and numbers
 * come from the curated protections (packages/content/src/shelter.ts): a
 * protection with no source shows "We don't know how much this helps yet"
 * and adds nothing.
 */

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const fToC = (v: number, units: "C" | "F" | undefined) => (units === "F" ? Math.round(((v - 32) * 5) / 9) : v);

/** Ink-line drawings for the protections (card paper, one stroke weight). */
export function ProtectionDrawing({ id, className }: { id: ProtectionId; className?: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, pathLength: 1, className: "draw" };
  return (
    <svg viewBox="0 0 56 40" width="56" height="40" aria-hidden className={cn("flex-none text-ink", className)}>
      {id === "cold-frame" ? (
        <>
          <path {...p} d="M6 34 V20 L50 12 V34 Z" />
          <path {...p} d="M6 20 L50 12" style={{ animationDelay: "300ms" }} />
        </>
      ) : id === "cloche" ? (
        <>
          <path {...p} d="M10 32 Q10 8 28 8 Q46 8 46 32" />
          <path {...p} d="M4 32 H52" style={{ animationDelay: "250ms" }} />
        </>
      ) : id === "fleece" ? (
        <>
          <path {...p} d="M4 26 Q16 14 28 24 T52 22" />
          <path {...p} d="M6 32 H50" style={{ animationDelay: "250ms" }} />
        </>
      ) : id === "polytunnel" ? (
        <>
          <path {...p} d="M6 34 Q6 6 28 6 Q50 6 50 34" />
          <path {...p} d="M17 34 Q17 12 28 12 Q39 12 39 34" style={{ animationDelay: "250ms" }} />
        </>
      ) : id === "mini-greenhouse" ? (
        <>
          <path {...p} d="M12 34 V14 L28 6 L44 14 V34 Z" />
          <path {...p} d="M12 22 H44 M12 28 H44" style={{ animationDelay: "250ms" }} />
        </>
      ) : id === "bubble-wrap" ? (
        <path {...p} strokeDasharray="3 3" className="" d="M8 6 H48 V34 H8 Z M28 6 V34 M8 20 H48" />
      ) : (
        <>
          <path {...p} d="M4 10 H52" />
          <path {...p} d="M8 10 L14 30 M20 10 L26 30 M32 10 L38 30 M44 10 L50 30" style={{ animationDelay: "250ms" }} />
        </>
      )}
    </svg>
  );
}

/** "About 3–4 weeks longer at each end · RHS: cloches", or the honest unknown. */
export function effectLine(p: Protection): string {
  return isSourced(p) ? `${p.effect} · ${sourceWords(p.sources.map((s) => s.title))}` : "We don't know how much this helps yet.";
}

/** "RHS: cold frames; growing for winter" (one "RHS:", short names). */
export function sourceWords(titles: string[]): string {
  const byWho = new Map<string, string[]>();
  for (const t of titles) {
    const [who, ...rest] = t.split(": ");
    const what = rest.join(": ").replace(/^Vegetables: /, "").replace(/ and mini-greenhouses$/, "");
    byWho.set(who, [...(byWho.get(who) ?? []), what.charAt(0).toLowerCase() + what.slice(1)]);
  }
  return [...byWho].map(([who, whats]) => `${who}: ${[...new Set(whats)].join("; ")}`).join(" · ");
}

export type Climate = "mild" | "cold" | "hot";

export function climateKind(place: ReturnType<typeof placeOf>): Climate {
  if (!place?.grow) return "mild";
  // A hard winter is the bigger gap where both happen (Seoul): it leads.
  if (Math.min(...place.grow.meanTemp) < MILD_WINTER_C) return "cold";
  return hotSummer(place) ? "hot" : "mild";
}

/** Union of several plans (the whole field). */
export function joinPlans(plans: YearPlan[]): YearPlan {
  return {
    outside: Array.from({ length: 12 }, (_, i) => plans.some((p) => p.outside[i])),
    sheltered: Array.from({ length: 12 }, (_, i) => plans.some((p) => p.sheltered[i])),
    eat: Array.from({ length: 12 }, (_, i) => [...new Set(plans.flatMap((p) => p.eat[i]))].slice(0, 2)),
  };
}

export const cropNames = (ids: string[]) => listWords(ids.map((id) => cropById(id)?.name.toLowerCase() ?? id));
