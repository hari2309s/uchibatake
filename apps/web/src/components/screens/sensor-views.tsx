"use client";

/*
 * What the sensors say, where it shows outside the Sensors screens: notices on Home
 * (MC08b), a space's block (MC07b) and the history line. Kept apart from components/sensors,
 * whose setup flows bring the Bluetooth and home-hub code: these pages don't need it.
 */
import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { Hitokoto } from "@/components/ui/notes";
import { NoticeRow, type NoticeKind } from "@/components/ui/notice";
import { useSensorHours, useSensors, useSettings, useSpaces } from "@/lib/data/hooks";
import type { SensorHour, Space } from "@uchibatake/core/types";
import { isoDate } from "@uchibatake/core/dates";
import { deg } from "@uchibatake/core/forecast";
import { hourKey } from "@/lib/sensors/record";
import { agoWords, brightHours, clockWords, humidityWord, latestHours, phWord, sensorNotices, soilWord, stateOf, tempWord } from "@uchibatake/core/sensor-words";
import { useNow } from "@/lib/use-now";

/** Mini history line: one sumi line and a soft comfort band, no grid. Labels in words, beside it. */
export function HistoryLine({ points, band, from, to, height = 90, label }: { points: { t: number; v: number }[]; band?: [number, number]; from: number; to: number; height?: number; label: string }) {
  if (points.length < 2) return null;
  const vs = points.map((p) => p.v).concat(band ?? []);
  const lo = Math.min(...vs) - 1;
  const hi = Math.max(...vs) + 1;
  const W = 320;
  const x = (t: number) => ((t - from) / (to - from)) * W;
  const y = (v: number) => height - ((v - lo) / (hi - lo)) * height;
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label={label} preserveAspectRatio="none" className="block">
      {band ? <rect x="0" y={y(band[1])} width={W} height={Math.max(0, y(band[0]) - y(band[1]))} fill="var(--wash)" /> : null}
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="draw" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const hourTime = (h: SensorHour) => new Date(`${h.hour}:30:00`).getTime();

/** MC07b on a space's page: each sensor's reading in words, the last 24 hours, and a ひとこと. */
export function SensorBlock({ space }: { space: Space }) {
  const sensors = useSensors(space.id);
  const now = useNow();
  const since = hourKey(new Date(now - 25 * 3_600_000));
  const hours = useSensorHours(since);
  const settings = useSettings();
  const active = (sensors ?? []).filter((s) => !s.removed_on);
  if (!active.length || !hours) return null;
  const units = settings?.units;
  const latest = latestHours(hours);
  const shelteredHere = space.type === "greenhouse" || !!space.shelter?.protections.length;
  const rows: { k: string; word: string; v: string; quiet: boolean }[] = [];
  const tips: string[] = [];
  for (const s of active) {
    const last = latest.get(s.id);
    const state = stateOf(s, last, now);
    const quiet = state === "quiet";
    const q = quiet ? (last ? `quiet since ${clockWords(last.last_at)}` : "no reading yet") : null;
    const battery = state === "battery" ? "battery low" : null;
    if (state === "battery") tips.push(`Change the ${s.kind === "air" ? "" : `${s.kind} `}sensor's battery this week.`);
    if (quiet) tips.push(`The ${s.kind === "air" ? "temperature" : s.kind} sensor has gone quiet. It may be out of range, or its battery may be flat. The app goes on with the forecast.`);
    if (s.kind === "air") {
      if (!last || last.temp !== null) rows.push({ k: "Temperature", word: q ?? battery ?? tempWord(last!.temp!), v: last?.temp != null ? deg(last.temp, units) : "—", quiet });
      if (last?.humidity != null) rows.push({ k: "Humidity", word: q ?? humidityWord(last.humidity, shelteredHere), v: `${Math.round(last.humidity)}%`, quiet });
    } else if (s.kind === "soil") rows.push({ k: "Soil", word: q ?? battery ?? (last?.soil != null ? `${Math.round(last.soil)}%` : ""), v: last?.soil != null ? soilWord(last.soil) : "—", quiet });
    else if (s.kind === "light") rows.push({ k: "Light", word: q ?? battery ?? "bright hours today", v: `${brightHours(hours, s.id, isoDate())} h`, quiet });
    else {
      if (last?.level != null || !last) rows.push({ k: "Tank", word: q ?? battery ?? "left", v: last?.level != null ? `${Math.round(last.level)}%` : "—", quiet });
      if (last?.ph != null) rows.push({ k: "Water", word: q ?? phWord(last.ph), v: `pH ${last.ph.toFixed(1)}`, quiet });
      if (last?.ec != null) rows.push({ k: "Feed", word: q ?? "strength (EC)", v: last.ec.toFixed(1), quiet });
    }
  }
  // The last 24 hours, from the first air sensor that has them.
  const air = active.find((s) => s.kind === "air");
  const day = air ? hours.filter((h) => h.sensor_id === air.id && h.temp !== null) : [];
  const coldest = day.reduce<SensorHour | null>((a, h) => (h.temp_min !== null && (!a || h.temp_min < a.temp_min!) ? h : a), null);
  const warmest = day.reduce<SensorHour | null>((a, h) => (h.temp_max !== null && (!a || h.temp_max > a.temp_max!) ? h : a), null);
  const newest = active.map((s) => latest.get(s.id)?.last_at ?? 0).reduce((a, b) => Math.max(a, b), 0);
  return (
    <section aria-label="Sensors" className="rise px-8 pt-[30px]" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-normal uppercase tracking-[.16em] text-ink-soft">From the sensors</h2>
        {newest ? <span className="text-[15px] text-ink-soft">{agoWords(newest, now)}</span> : null}
      </div>
      <div className="flex flex-col pt-2">
        {rows.map((r, i) => (
          <div key={`${r.k}${i}`} className={cn("flex items-baseline justify-between gap-4 border-t border-rule py-3 last:border-b", r.quiet && "text-ink-soft")}>
            <span className="flex flex-col">
              <span className="text-[17px]">{r.k}</span>
              <span className={cn("text-[16px]", r.quiet ? "" : "text-ink-soft")}>{r.word}</span>
            </span>
            <span className="font-mincho text-[26px] leading-none">{r.v}</span>
          </div>
        ))}
      </div>
      {day.length >= 2 && coldest && warmest ? (
        <div className="pt-5">
          <span className="text-[15px] uppercase tracking-[.16em] text-ink-soft">Last 24 hours</span>
          <div className="pt-2">
            <HistoryLine points={day.map((h) => ({ t: hourTime(h), v: h.temp! }))} band={[5, 15]} from={now - 24 * 3_600_000} to={now} label={`Temperature over the last 24 hours, from ${deg(coldest.temp_min!, units)} to ${deg(warmest.temp_max!, units)}`} />
          </div>
          <div className="flex justify-between pt-2 text-[16px]">
            <span>
              Coldest <span className="font-mincho text-[20px]">{deg(coldest.temp_min!, units)}</span> <span className="text-ink-soft">at {clockWords(hourTime(coldest) - 30 * 60_000)}</span>
            </span>
            <span>
              Warmest <span className="font-mincho text-[20px]">{deg(warmest.temp_max!, units)}</span> <span className="text-ink-soft">at {clockWords(hourTime(warmest) - 30 * 60_000)}</span>
            </span>
          </div>
        </div>
      ) : null}
      {tips.length ? <Hitokoto className="mt-6">{tips.join(" ")}</Hitokoto> : null}
      <Link href="/sensors" className="tap inline-flex min-h-11 items-center pt-2 text-[16px] text-ink-soft underline underline-offset-4">
        Sensors ›
      </Link>
    </section>
  );
}

const NOTICE_OF = { 湿: "damp", 渇: "dry", 水: "water", 暑: "heat" } as const satisfies Record<string, NoticeKind>;

/** MC08b on Home: notices from the sensors' readings, in the same rows as the forecast's. */
export function SensorNotices() {
  const sensors = useSensors();
  const spaces = useSpaces();
  const now = useNow();
  const since = hourKey(new Date(now - 12 * 3_600_000));
  const hours = useSensorHours(since);
  if (!sensors?.length || !spaces || !hours) return null;
  const notices = sensorNotices(spaces, sensors, hours, now);
  if (!notices.length) return null;
  return (
    <div className="rise mx-8 mt-7 flex flex-col" style={{ "--i": 1 } as React.CSSProperties}>
      {notices.map((n) => (
        <NoticeRow key={`${n.kanji}${n.title}`} kind={NOTICE_OF[n.kanji]} title={n.title} detail={n.detail} href={n.href} />
      ))}
    </div>
  );
}
