"use client";

import { cropById, protectionById } from "@uchibatake/content";
import { useState } from "react";
import { BackBar } from "@/components/ui/bars";
import { cn } from "@/components/ui/cn";
import { PageLoader } from "@/components/ui/page-loader";
import { useHousehold, usePlantings, useSpace, useSpaces } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { addTask } from "@/lib/data/repo";
import { Seal } from "@/components/ui/seal";
import { shelterOf } from "@uchibatake/core/microclimate";
import { placeOf } from "@/lib/place-climate";
import { useToday } from "@/lib/use-today";
import { isoDate } from "@uchibatake/core/dates";
import { inWindowsSafe, shelteredWindowsSafe } from "./months-card";

/** Salad leaves that keep going in winter under cover (RHS: growing for winter), for MC10. */
const WINTER_SALADS = ["lambs-lettuce", "mizuna", "pak-choi", "komatsuna", "chard", "parsley"];

const STEP_DAYS = 21;

/** MC10: winter salads under cover, sown a little every three weeks, as a row of seed packets. */
export function WinterSalads({ spaceId }: { spaceId: string }) {
  const { db } = useData();
  const space = useSpace(spaceId);
  const household = useHousehold();
  const spaces = useSpaces();
  const plantings = usePlantings();
  const today = useToday();
  const [added, setAdded] = useState<string[]>([]);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (!space || !household || !plantings || !spaces || !today) return <PageLoader back={{ href: `/spaces/${spaceId}`, label: "Back" }} />;
  const place = placeOf(household);
  const shelter = shelterOf(space);
  const what = shelter.protections.map(protectionById)[0]?.name.toLowerCase() ?? (space.greenhouse ? "greenhouse" : "cover");
  // Crops that suit this space, with a sheltered sowing window.
  const candidates = WINTER_SALADS.map((id) => cropById(id)!).filter((c) => c && c.sources.length).map((c) => ({ c, w: shelteredWindowsSafe(c.id, place, shelter) })).filter((x) => x.w?.sow?.length || x.w?.sowIndoors?.length);
  const md = (iso: string) => iso.slice(5);
  const inSow = (x: (typeof candidates)[number], iso: string) => [...(x.w?.sow ?? []), ...(x.w?.sowIndoors ?? [])].some((w) => inWindowsSafe(md(iso), w));
  // Packets every three weeks, from about two months back to three months ahead.
  const start = new Date(`${today}T12:00:00`);
  const packets: { on: string; crop: string }[] = [];
  for (let k = -3; k <= 5; k++) {
    const d = new Date(start.getTime() + k * STEP_DAYS * 86_400_000);
    const on = isoDate(d);
    const fits = candidates.filter((x) => inSow(x, on));
    if (fits.length) packets.push({ on, crop: fits[(k + 30) % fits.length].c.id });
  }
  const sown = (p: { on: string; crop: string }) => plantings.some((x) => x.space_id === space.id && x.crop_id === p.crop && Math.abs(new Date(`${x.started_on}T12:00:00`).getTime() - new Date(`${p.on}T12:00:00`).getTime()) <= 10 * 86_400_000);
  const next = packets.find((p) => p.on >= today && !sown(p));
  const sill = spaces.find((s) => s.type === "windowsill");
  const longDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

  return (
    <div className="pb-10">
      <BackBar href={`/spaces/${space.id}`} label={space.name} />
      <div className="flex flex-col gap-2 px-8 pt-3">
        <h1 className="rise font-mincho text-[30px] font-normal leading-[1.2]">Winter salads under the {what}</h1>
        <p className="rise text-[17px] leading-[1.6] text-ink-body" style={{ "--i": 1 } as React.CSSProperties}>
          Sow a little every 3 weeks, so there&apos;s always something to pick.
        </p>
      </div>
      {packets.length ? (
        <ol className="flex flex-col px-8 pt-6">
          {packets.filter((p) => p.on >= today || sown(p)).map((p, i) => {
            const isSown = sown(p);
            const isNext = next === p;
            const later = !isSown && !isNext && p.on > today;
            const name = cropById(p.crop)!.name;
            return (
              <li key={p.on} className="rise flex items-center gap-4 border-t border-rule py-3.5 last:border-b" style={{ "--i": i + 2 } as React.CSSProperties}>
                <span className={cn("flex h-[54px] w-[42px] flex-none items-center justify-center rounded-[3px]", isSown ? "border border-rule bg-card" : isNext ? "border-2 border-ink" : "border-[1.5px] border-dashed border-rule-dash")}>
                  {isSown ? <Seal kind="種" size={26} /> : null}
                </span>
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-[15px] uppercase tracking-[.12em] text-ink-soft">
                    {longDay(p.on)}
                    {isNext ? " · next" : ""}
                  </span>
                  <span className={cn("text-[17px]", later && "text-ink-soft")}>
                    {name}
                    {isSown ? " · sown" : isNext ? ", one short row" : ""}
                  </span>
                </span>
                {isNext ? (
                  <button
                    type="button"
                    disabled={added.includes(p.on)}
                    onClick={async () => {
                      await addTask(db, { title: `Sow ${name.toLowerCase()}`, detail: `One short row, under the ${what}.`, how: null, why: "A little every three weeks keeps winter salads coming.", space_id: space.id, planting_ids: [], due_on: p.on, due_time: null, slot: null, assignee_id: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "rule", rule_key: `succession:${space.id}:${p.crop}:${p.on}` });
                      setAdded((a) => [...a, p.on]);
                    }}
                    className="tap min-h-11 flex-none text-[16px] font-medium underline underline-offset-4 disabled:no-underline disabled:opacity-50"
                  >
                    {added.includes(p.on) ? "On your jobs" : "Add to jobs"}
                  </button>
                ) : null}
              </li>
            );
          })}
          {sill ? (
            <li className="flex items-center gap-4 py-3.5 text-ink-soft">
              <span className="flex h-[54px] w-[42px] flex-none rounded-[3px] border-[1.5px] border-dashed border-rule-dash" />
              <span className="text-[17px]">And pea shoots, on the {sill.name.toLowerCase()}, any time.</span>
            </li>
          ) : null}
        </ol>
      ) : (
        <p className="px-8 pt-6 text-[17px] leading-[1.6] text-ink-body">Nothing to sow under the {what} for the next few months here. Look again as the season turns.</p>
      )}
    </div>
  );
}
