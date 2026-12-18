"use client";

import { datesFrom, isMaritime, microseasonFor, regionOf, SEASON_TABLES, seasonFor, seasonsFromNormals, type Place as CropPlace } from "@uchibatake/content";
import { seasonTableFor, type Place } from "@uchibatake/core/place";
import { firstSeason, type FirstSeason } from "@uchibatake/core/plan";
import { useEffect, useRef, useState } from "react";
import { InkDropLoader } from "@/components/ui/enso";
import { Field } from "@/components/ui/field";
import { cn } from "@/components/ui/cn";
import { climateFor } from "@/lib/climate";
import { growOf } from "@/lib/onboarding";
import { searchPlaces } from "@/lib/place";
import { useToday } from "@/lib/use-today";
import { NUMERALS } from "@/components/onboarding/flow";
import { h2, lead, rise, section } from "./shared";

/*
 * "Your town, today": the app's own season and first-season logic, run on the
 * welcome page for a town the visitor types. The words go to Open-Meteo to find
 * it, then its rough area for 30 years of temperatures; nothing is kept. Every
 * line comes from the curated crop data and the climate, the same as in the app.
 */

const SPACES = [
  { key: "balcony", type: "balcony" as const, name: "Balcony" },
  { key: "windowsill", type: "windowsill" as const, name: "Windowsill" },
];

/** Where a crop's dates come from here, in plain words (all-year indoor dates are the same anywhere). */
const FROM: Record<Exclude<NonNullable<ReturnType<typeof datesFrom>>, "indoors">, string> = {
  rhs: "Dates from the RHS, which fit mild, sea-side climates like this one.",
  japan: "Dates from Sakata Seed's calendars for this part of Japan.",
  "worked-out": "Dates worked out from this town's frost dates and temperatures, 1991–2020.",
};

interface Reading {
  town: Place;
  label: string;
  poem: string;
  plan: FirstSeason;
  sources: string[];
  /** We have no dates for this climate. */
  unknown: boolean;
}

export function YourTown() {
  const today = useToday();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [state, setState] = useState<"idle" | "reading" | "failed">("idle");
  const [reading, setReading] = useState<Reading | null>(null);
  // Why a reading is taking a while: a slow first read, or Open-Meteo's minute between towns.
  const [note, setNote] = useState<"slow" | "wait" | null>(null);
  const aborter = useRef<AbortController | null>(null);
  const reader = useRef<AbortController | null>(null);
  useEffect(() => () => reader.current?.abort(), []);

  // Town search, debounced (only the typed words are sent).
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(async () => {
      aborter.current?.abort();
      const ac = (aborter.current = new AbortController());
      try {
        setResults(await searchPlaces(q, ac.signal));
        setState((s) => (s === "failed" ? "idle" : s));
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState("failed");
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const pick = async (town: Place) => {
    if (!today) return;
    aborter.current?.abort();
    reader.current?.abort();
    const ac = (reader.current = new AbortController());
    setResults([]);
    setQ("");
    setReading(null);
    setState("reading");
    setNote(null);
    // A town nobody has asked about lately can take Open-Meteo most of a minute to read.
    const slow = setTimeout(() => !ac.signal.aborted && setNote((n) => n ?? "slow"), 8000);
    try {
      const summary = await climateFor(town.lat, town.lon, ac.signal, () => !ac.signal.aborted && setNote("wait"));
      const table = seasonTableFor(town);
      const place: CropPlace = { climate: (table && SEASON_TABLES[table]?.climate) || summary.type, country: town.country, hemisphere: town.lat < 0 ? -1 : 1, grow: growOf(summary) };
      const seasons = (table && SEASON_TABLES[table]) || seasonsFromNormals(summary.normals, town.name);
      const now = seasonFor(seasons, today.slice(5));
      const plan = firstSeason({ spaces: SPACES, today, place, region: regionOf(town.country) });
      // Scraps in a glass have no dates; everything else says where its dates come from.
      const dated = [...plan.items, ...(plan.meanwhile ? [plan.meanwhile] : [])].filter((i) => i.how !== "scraps").map((i) => i.crop);
      const sources = [...new Set(dated.map((c) => datesFrom(c, place)).filter((x): x is keyof typeof FROM => !!x && x !== "indoors"))].map((k) => FROM[k]);
      setReading({ town, label: now.season.name, poem: now.season.poem, plan, sources, unknown: !place.grow && !isMaritime(place) });
      setState("idle");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setState("failed");
    } finally {
      clearTimeout(slow);
      if (!ac.signal.aborted) setNote(null);
    }
  };

  const items = reading ? [...reading.plan.items, ...(reading.plan.meanwhile ? [reading.plan.meanwhile] : [])] : [];
  const outside = reading && !regionOf(reading.town.country);

  return (
    <section id="your-town" className={cn(section, "grid gap-x-20 gap-y-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
      <div className="flex flex-col gap-5">
        <h2 {...rise(0)} className={h2}>
          Try your own town
        </h2>
        <p {...rise(1)} className={cn(lead, "max-w-[28em]")}>
          This isn&apos;t a picture of the app. Type a town and it reads 30 years of that town&apos;s temperatures, works out its season today, and picks what could start this week on a balcony or a windowsill.
        </p>
        <div {...rise(2)} className="relative max-w-[26em]">
          <Field label="Your town" placeholder="Leeds, Lyon, Sapporo…" value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
          {results.length && q.trim().length >= 2 ? (
            <ul className="m-0 flex list-none flex-col border-b border-rule p-0">
              {results.map((r) => (
                <li key={`${r.lat},${r.lon}`}>
                  <button type="button" onClick={() => pick(r)} className="flex min-h-11 w-full flex-col items-start border-t border-wash py-2 text-left">
                    <span className="text-[17px]">{r.name}</span>
                    {r.detail ? <span className="text-[15px] text-ink-soft">{r.detail}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <p className="max-w-[28em] text-[15px] text-ink-soft">The town you type goes to Open-Meteo to find it and read its weather history. Nothing is saved.</p>
      </div>

      <div aria-live="polite" className="min-h-[320px] border-l border-rule pl-[clamp(20px,3vw,40px)]">
        {state === "reading" ? (
          <div className="flex flex-col items-start gap-3 pt-2">
            <span className="text-[16px] text-ink-soft">Reading thirty years of weather…</span>
            <InkDropLoader label="Reading thirty years of weather" className="fade-in" />
            {note ? (
              <p className="fade-in max-w-[26em] pt-2 text-[16px] leading-normal text-ink-soft">
                {note === "wait"
                  ? "Open-Meteo, who lend us the weather, ask us to slow down for a minute. We'll read this town as soon as they let us."
                  : "Some towns take longer to read, up to a minute. It's still coming."}
              </p>
            ) : null}
          </div>
        ) : state === "failed" ? (
          <p className="pt-2 text-[17px] text-ink-soft">We couldn&apos;t read that town&apos;s weather just now. Try again in a moment.</p>
        ) : reading ? (
          <div className="flex flex-col gap-6">
            <div className="rise flex flex-col gap-1.5">
              <span className="text-[15px] tracking-[.06em] text-ink-soft">
                {reading.town.name}
                {reading.town.detail ? `, ${reading.town.detail}` : ""} · today
              </span>
              <span className="font-mincho text-[clamp(28px,3vw,40px)] leading-[1.2]">
                {reading.label} · {reading.poem}
              </span>
              <span className="font-mincho text-[17px] text-ink-soft">In Japan: {microseasonFor(today!.slice(5)).english.replace(/^./, (c) => c.toLowerCase())}</span>
            </div>
            {reading.unknown ? (
              <p className="text-[17px]">We don&apos;t have growing dates for this climate yet, so we won&apos;t guess.</p>
            ) : items.length ? (
              <ol className="m-0 flex list-none flex-col p-0">
                {items.map((item, i) => (
                  <li key={item.crop.id} className="rise flex gap-[18px] border-t border-rule py-4 last:border-b" style={{ "--i": i + 1 } as React.CSSProperties}>
                    <span aria-hidden className="w-5 font-mincho text-[20px]">
                      {NUMERALS[i]}
                    </span>
                    <div className="flex flex-1 flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-mincho text-[22px]">{item.crop.name}</span>
                        <span className="text-[16px] text-ink-soft">{item.space.name}</span>
                      </div>
                      <span className="text-[16px] leading-normal text-ink-body">{item.line}</span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-[17px]">Nothing we&apos;d start on a balcony or a windowsill there this week. The app would tell you when the season turns.</p>
            )}
            {reading.plan.later ? <p className="text-[16px] text-ink-soft">{reading.plan.later.line}</p> : null}
            {reading.sources.length ? <p className="text-[15px] text-ink-soft">{reading.sources.join(" ")}</p> : null}
            {outside ? <p className="text-[15px] text-ink-soft">Uchibatake is made for Europe, the UK and Japan for now, so check these with a local grower.</p> : null}
          </div>
        ) : (
          <TownEmpty />
        )}
      </div>
    </section>
  );
}

/** Before a town: an ink drawing of a weather vane over a roof, and one line. */
function TownEmpty() {
  return (
    <div className="flex flex-col items-start gap-4 pt-2">
      <svg width="132" height="110" viewBox="0 0 132 110" role="img" aria-label="Ink drawing of a weather vane on a roof" className="ink">
        <g fill="none" stroke="var(--ink)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 104 L66 62 L124 104" />
          <path d="M66 62 L66 18" />
          <path d="M48 30 L66 30 L84 30" />
          <path d="M84 30 L76 24 M84 30 L76 36" />
          <path d="M48 30 C44 26 42 24 40 22 M48 30 C44 34 42 36 40 38" />
          <path d="M58 44 L74 44 M66 38 L66 50" strokeWidth="1.2" />
          <path d="M92 16 C98 14 104 16 110 14" strokeDasharray="1 5" />
          <path d="M18 22 C24 20 28 24 34 22" strokeDasharray="1 5" />
        </g>
      </svg>
      <p className="max-w-[24em] text-[17px] text-ink-soft">Your town&apos;s season will appear here, with what could start this week.</p>
    </div>
  );
}
