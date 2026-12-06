/*
 * The forecast's shape (now, and seven days), and its numbers in words: temperatures in
 * the family's units, durations. Fetching and keeping it is in the app
 * (apps/web/src/lib/forecast.ts).
 */

export interface Day {
  date: string;
  code: number;
  words: string;
  hi: number;
  lo: number;
  /** % chance of rain, and mm expected over the whole day. */
  rainChance: number;
  rainMm: number;
  /** mm that had already fallen today when the forecast was fetched (today only). */
  rainSoFarMm?: number;
  sunrise: string;
  sunset: string;
  /** Seconds of sunshine and of daylight. */
  sunshine: number;
  daylight: number;
}

export interface Forecast {
  at: number;
  lat: number;
  lon: number;
  now: { tempC: number; words: string; windKmh: number };
  days: Day[];
}

/** "3 h 10 min", "40 min", "barely any" (as the design's own duration words). */
export function durationWords(seconds: number, short = false): string {
  const m = Math.round(seconds / 600) * 10;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (m < 15) return short ? "none" : "barely any";
  if (short) return h ? `${h}h${r ? ` ${r}m` : ""}` : `${r}m`;
  return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`;
}

export const toUnits = (c: number, units: "C" | "F" | undefined) => Math.round(units === "F" ? (c * 9) / 5 + 32 : c);

/** A temperature with a real minus sign: "−2°". */
export const deg = (c: number, units: "C" | "F" | undefined) => `${String(toUnits(c, units)).replace("-", "−")}°`;
