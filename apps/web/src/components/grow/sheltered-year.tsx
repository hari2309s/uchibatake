"use client";

import { isSourced, protectionById, regionOf } from "@uchibatake/content";
import Link from "next/link";
import { BackBar } from "@/components/ui/bars";
import { ButtonLink } from "@/components/ui/button";
import { MonthBand } from "@/components/ui/month-band";
import { PageLoader } from "@/components/ui/page-loader";
import { useHousehold, usePlantings, useSpace } from "@/lib/data/hooks";
import { deg } from "@uchibatake/core/forecast";
import { isIndoors } from "@uchibatake/core/space-words";
import { MONTHS, shelterOf, shelterWords, yearPlan } from "@uchibatake/core/microclimate";
import { placeOf } from "@/lib/place-climate";
import { useToday } from "@/lib/use-today";
import { addDays, isoDate } from "@uchibatake/core/dates";
import { cropNames, sourceWords } from "./shared";

/** Last night (6 pm to 9 am) from a sensor's hours, if it read most of it. */
export function lastNightOf(hours: { hour: string; temp: number | null; temp_min: number | null }[], at: number): { on: string; low: number; lowAt: number; points: { t: number; v: number }[]; from: number; to: number } | null {
  const now = new Date(at);
  // The last whole night: the one that ended at 9 this morning, or (before 9) yesterday morning.
  const on = now.getHours() >= 9 ? isoDate(now) : addDays(isoDate(now), -1);
  const from = new Date(`${addDays(on, -1)}T18:00:00`).getTime();
  const to = new Date(`${on}T09:00:00`).getTime();
  const night = hours.filter((h) => h.temp_min !== null && h.temp !== null && h.hour >= `${addDays(on, -1)}T18` && h.hour <= `${on}T08`);
  if (night.length < 6) return null;
  const coldest = night.reduce((a, h) => (h.temp_min! < a.temp_min! ? h : a));
  return { on, low: coldest.temp_min!, lowAt: new Date(`${coldest.hour}:00:00`).getTime(), points: night.map((h) => ({ t: new Date(`${h.hour}:30:00`).getTime(), v: h.temp! })), from, to };
}

/** MC04a dial: a half-ensō from −10° to 30°, the needle turning to the coldest reading. */
export function Dial({ value, units }: { value: number; units: "C" | "F" | undefined }) {
  const t = Math.min(1, Math.max(0, (value + 10) / 40));
  const angle = -90 + t * 180;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 220 124" width="220" height="124" aria-hidden>
        <path d="M14 112 A96 96 0 0 1 206 112" fill="none" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" pathLength={1} className="draw" />
        <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "110px 112px", transformBox: "view-box", transition: "transform 600ms cubic-bezier(.2,.8,.3,1)" }}>
          <line x1="110" y1="112" x2="110" y2="34" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
        </g>
        <circle cx="110" cy="112" r="5" fill="var(--ink)" />
      </svg>
      <div className="flex w-[220px] justify-between pt-1 font-mincho text-[16px] text-ink-soft">
        <span>{deg(-10, units)}</span>
        <span>{deg(30, units)}</span>
      </div>
    </div>
  );
}

/** MC06 Your year, sheltered: outside as it is, with the shelter (new months darker), and what you could eat each month. */
export function ShelteredYear({ spaceId }: { spaceId: string }) {
  const space = useSpace(spaceId);
  const household = useHousehold();
  const plantings = usePlantings();
  const today = useToday();
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (!space || !household || !plantings || !today) return <PageLoader back={{ href: `/spaces/${spaceId}`, label: "Back" }} />;
  const place = placeOf(household);
  const region = regionOf(household.country);
  const shelter = shelterOf(space);
  const plan = yearPlan(space, plantings, place, region, shelter);
  const outside = yearPlan(space, plantings, place, region, { protections: [] });
  const now = Number(today.slice(5, 7)) - 1;
  const ps = shelter.protections.map(protectionById).filter((p) => !!p);
  const what = shelterWords(space) ?? (isIndoors(space) ? "indoors" : "no shelter yet");
  const first = ps[0]?.name.toLowerCase() ?? (space.greenhouse ? "greenhouse" : "shelter");
  const sources = [...new Set(ps.filter((p) => isSourced(p!)).flatMap((p) => p!.sources.map((s) => s.title)))];
  const winterSalads = ps.some((p) => p!.winterLeaves);

  return (
    <div className="pb-10">
      <BackBar href={`/spaces/${space.id}`} label={space.name} />
      <div className="flex flex-col gap-1.5 px-8 pt-3">
        <span className="rise text-[16px] text-ink-soft">
          {space.name} · {what.split(" · ")[0].toLowerCase()}
        </span>
        <h1 className="rise font-mincho text-[32px] font-normal" style={{ "--i": 1 } as React.CSSProperties}>
          Your year, sheltered
        </h1>
      </div>
      <div className="px-8 pt-6">
        <MonthBand outside={outside.sheltered} sheltered={plan.sheltered} now={now} outsideLabel="Outside, as it is" shelteredLabel={isIndoors(space) ? "Indoors" : `With your ${first}`} />
        <p className="rise pt-3 text-[15px] leading-normal text-ink-soft" style={{ "--i": 3 } as React.CSSProperties}>
          {plan.sheltered.some((m, i) => m && !outside.sheltered[i]) ? "The darker months are new. " : ""}
          {[sources.length ? sourceWords(sources) : null, place?.grow ? "Open-Meteo, 30 years of local temperatures" : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <section aria-label="What you could eat each month" className="rise px-8 pt-8" style={{ "--i": 4 } as React.CSSProperties}>
        <h2 className="font-mincho text-[24px] font-normal">What you could eat each month</h2>
        <div className="grid grid-cols-2 gap-x-6 pt-3">
          {[0, 6, 1, 7, 2, 8, 3, 9, 4, 10, 5, 11].map((m) => (
            <div key={m} className="grid grid-cols-[40px_1fr] gap-2 py-1.5">
              <span className="font-mincho text-[17px] font-bold">{MONTHS[m]}</span>
              <span className="text-[16px] leading-snug text-ink-body">{plan.eat[m].length ? cropNames(plan.eat[m]) : "A resting month. Plan, sort seeds, read."}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="rise flex flex-col items-center gap-2.5 px-8 pt-8" style={{ "--i": 5 } as React.CSSProperties}>
        <ButtonLink href={winterSalads ? `/spaces/${space.id}/winter-salads` : `/add?space=${encodeURIComponent(space.id)}`}>Plan these months</ButtonLink>
        <Link href={`/grow/setup?space=${encodeURIComponent(space.id)}`} className="tap inline-flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
          Change the shelter
        </Link>
      </div>
    </div>
  );
}
