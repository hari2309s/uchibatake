/*
 * The climate in words, and its monthly normals and frost dates from 30 years of daily
 * history (the fetching is in the app: apps/web/src/lib/climate.ts).
 */
import { climateType, type ClimateNormals, type ClimateType } from "@uchibatake/content";
import { dateWords } from "./words.ts";

/** Weather words, as in the design's own weather code mapping. */
export function weatherWords(code: number): string {
  if (code === 0) return "Clear";
  if (code <= 2) return "Some sun";
  if (code === 3) return "Grey";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  return "Stormy";
}

export interface ClimateSummary {
  normals: ClimateNormals;
  type: ClimateType;
  /** "MM-DD" typical first autumn frost / last spring frost, or null when frost is rare. */
  firstFrost: string | null;
  lastFrost: string | null;
}

export interface Daily {
  time: string[];
  temperature_2m_mean: (number | null)[];
  temperature_2m_min: (number | null)[];
  temperature_2m_max: (number | null)[];
  precipitation_sum: (number | null)[];
}

const md = (iso: string) => iso.slice(5);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Monthly normals and frost dates from daily history (pure: tested without the network). */
export function summarise(latitude: number, d: Daily): ClimateSummary {
  const sums = Array.from({ length: 12 }, () => ({ mean: 0, min: 0, max: 0, n: 0, precip: 0 }));
  const years = new Set<string>();
  d.time.forEach((t, i) => {
    const m = Number(t.slice(5, 7)) - 1;
    const mean = d.temperature_2m_mean[i];
    const min = d.temperature_2m_min[i];
    const max = d.temperature_2m_max[i];
    if (mean === null || min === null || max === null) return;
    sums[m].mean += mean;
    sums[m].min += min;
    sums[m].max += max;
    sums[m].n += 1;
    sums[m].precip += d.precipitation_sum[i] ?? 0;
    years.add(t.slice(0, 4));
  });
  const nYears = Math.max(1, years.size);
  const normals: ClimateNormals = {
    latitude,
    meanTemp: sums.map((s) => s.mean / Math.max(1, s.n)),
    meanMin: sums.map((s) => s.min / Math.max(1, s.n)),
    meanMax: sums.map((s) => s.max / Math.max(1, s.n)),
    precip: sums.map((s) => s.precip / nYears),
  };

  // Frost dates per growing year (from midsummer to midsummer, so winters aren't cut in two).
  const north = latitude >= 0;
  const firsts: number[] = [];
  const lasts: number[] = [];
  const byYear = new Map<number, { first: number | null; last: number | null }>();
  d.time.forEach((t, i) => {
    const min = d.temperature_2m_min[i];
    if (min === null || min > 0) return;
    const date = new Date(`${t}T12:00:00Z`);
    const mid = Date.UTC(date.getUTCFullYear(), north ? 6 : 0, 1);
    const startYear = date.getTime() >= mid ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
    const start = Date.UTC(startYear, north ? 6 : 0, 1);
    const day = Math.round((date.getTime() - start) / 86_400_000);
    const y = byYear.get(startYear) ?? { first: null, last: null };
    y.first = y.first === null ? day : Math.min(y.first, day);
    y.last = y.last === null ? day : Math.max(y.last, day);
    byYear.set(startYear, y);
  });
  for (const y of byYear.values()) {
    if (y.first !== null) firsts.push(y.first);
    if (y.last !== null) lasts.push(y.last);
  }
  // Frost in fewer than a third of years counts as rare: say so rather than give a date.
  const common = byYear.size >= nYears / 3;
  const back = (day: number) => md(new Date(Date.UTC(2001, north ? 6 : 0, 1) + day * 86_400_000).toISOString().slice(0, 10));
  return {
    normals,
    type: climateType(normals),
    firstFrost: common && firsts.length ? back(median(firsts)) : null,
    lastFrost: common && lasts.length ? back(median(lasts)) : null,
  };
}

/** One plain line for the climate (01 Location: "Mild, damp, by the sea"). */
export function climateWords(c: ClimateSummary): string {
  const rain = c.normals.precip.reduce((a, b) => a + b, 0);
  switch (c.type) {
    case "temperate":
      return rain > 700 ? "Mild and damp" : "Mild";
    case "continental":
      return "Cold winters, warm summers";
    case "mediterranean":
      return "Dry summers, wet winters";
    case "tropical-wet-dry":
      return "Hot, with a wet and a dry season";
    case "tropical-wet":
      return "Hot and wet all year";
    case "arid":
      return "Dry";
    default:
      return "Cold, with short summers";
  }
}

export const frostWords = (mmdd: string | null) => (mmdd ? `Usually ${dateWords(mmdd)}` : "Rare here");
