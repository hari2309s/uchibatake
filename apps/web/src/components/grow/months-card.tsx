"use client";

import { cropById, eatByMonth, inWindows, protectionById, shelteredWindows, type ProtectionId } from "@uchibatake/content";
import Link from "next/link";
import { useMemo } from "react";
import { cn } from "@/components/ui/cn";
import { useHousehold, usePlantings, usePlantSpaces } from "@/lib/data/hooks";
import { Enso } from "@/components/ui/enso";
import { Seal } from "@/components/ui/seal";
import { isIndoors } from "@uchibatake/core/space-words";
import { MONTHS, shelterOf, yearPlan } from "@uchibatake/core/microclimate";
import { placeOf } from "@/lib/place-climate";
import { useToday } from "@/lib/use-today";
import { MONTH_NAMES, cropNames, joinPlans } from "./shared";

export const shelteredWindowsSafe = (id: string, place: ReturnType<typeof placeOf>, shelter: ReturnType<typeof shelterOf>) => {
  const c = cropById(id);
  return c ? shelteredWindows(c, place, shelter) : undefined;
};

export const inWindowsSafe = (md: string, w: { from: string; to: string }) => inWindows(md, [w]);

/** MC11 on Home: something to pick every month, the next gap, and what could close it. */
export function MonthsCard() {
  const household = useHousehold();
  const spaces = usePlantSpaces();
  const plantings = usePlantings();
  const today = useToday();
  // Worked out once per change to the field (not on every render of Home).
  const plan = useMemo(() => (household && spaces && plantings ? joinPlans(spaces.map((s) => yearPlan(s, plantings, placeOf(household), null, shelterOf(s), false))) : null), [household, spaces, plantings]);
  if (!household || !spaces || !plantings || !today || !plan) return null;
  const place = placeOf(household);
  if (!plantings.some((p) => p.status === "growing" || p.status === "planned")) return null;
  const own = Array.from({ length: 12 }, (_, i) => plan.sheltered[i]);
  const now = Number(today.slice(5, 7)) - 1;
  const order = Array.from({ length: 12 }, (_, k) => (now + k) % 12);
  const gap = order.find((m) => !own[m]);
  // What could close the next gap: a cloche, fleece or cold frame over something they already grow.
  let closer: string | null = null;
  if (gap !== undefined) {
    outer: for (const s of spaces.filter((x) => !isIndoors(x))) {
      for (const p of plantings.filter((x) => x.space_id === s.id && x.status === "growing" && x.crop_id)) {
        for (const id of ["cloche", "fleece", "cold-frame"] as ProtectionId[]) {
          if (s.shelter?.protections.includes(id)) continue;
          const tried = eatByMonth([p.crop_id!], place, { protections: [...(s.shelter?.protections ?? []), id] });
          if (tried.sheltered[gap].length) {
            closer = `A ${protectionById(id)!.name.toLowerCase()} over the ${s.name.toLowerCase()} ${cropById(p.crop_id!)!.name.toLowerCase()} could close it.`;
            break outer;
          }
        }
      }
    }
  }
  const nowNames = plan.eat[now].length ? cropNames(plan.eat[now]) : null;
  return (
    <section aria-label="Something to pick every month" className="rise px-8 pt-11" style={{ "--i": 5 } as React.CSSProperties}>
      <Link href="/grow" className="tap flex flex-col gap-3.5">
        <span className="text-[15px] uppercase tracking-[.16em] text-ink-soft">Something to pick every month</span>
        <span className="grid grid-cols-6 gap-y-3">
          {MONTHS.map((m, i) => (
            <span key={m} className="flex flex-col items-center gap-1">
              <span className="relative">
                <Enso value={own[i] ? 100 : 0} closed={own[i]} size={34} weight={3} label={`${m}: ${own[i] ? "something to pick" : "a gap"}`} className={own[i] ? undefined : "opacity-40"} />
                {own[i] && i === now ? (
                  <span className="absolute -right-2 -top-2">
                    <Seal kind="収" size={20} press />
                  </span>
                ) : null}
              </span>
              <span className={cn("text-[15px]", i === now ? "font-bold" : "text-ink-soft")}>{m}</span>
            </span>
          ))}
        </span>
        <span className="text-[16px] leading-normal text-ink-body">
          {nowNames ? `${MONTH_NAMES[now]}: ${nowNames}. ` : ""}
          {gap === undefined ? "Every month has something now." : `Next gap: ${MONTH_NAMES[gap]}. ${closer ?? "Plan, sort seeds, read."}`}
        </span>
      </Link>
    </section>
  );
}
