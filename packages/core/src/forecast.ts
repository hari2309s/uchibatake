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
  /** code: the WMO weather code now; isDay: the sun is up. Both missing on forecasts kept before they were. */
  now: { tempC: number; words: string; windKmh: number; code?: number; isDay?: boolean };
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

/**
 * A forecast job's text in this phone's units. The job says its temperature in °C ("down to −2°")
 * and keeps the value (`temp_c`): a family shares its jobs, and not everyone reads Celsius. A
 * phone on an older build still reads the °C text; a job without the value is as it was written.
 */
export const inUnits = (text: string, units: "C" | "F" | undefined, tempC?: number | null) => (typeof tempC === "number" && units === "F" ? text.split(deg(tempC, "C")).join(deg(tempC, units)) : text);

export type SkyKind = "sun" | "moon" | "some-sun" | "some-moon" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "storm";

/** Which sky to draw for a WMO weather code (the same groups as weatherWords). */
export function skyOf(code: number, isDay = true): SkyKind {
  if (code === 0) return isDay ? "sun" : "moon";
  if (code <= 2) return isDay ? "some-sun" : "some-moon";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  return "storm";
}

/**
 * Is the sun up now? From the day's sunrise and sunset ("HH:MM", local at the place) and the
 * time now, so a forecast kept overnight still shows the sun in the morning. Falls back to
 * `fallback` when the day has no times.
 */
export function sunUp(day: Pick<Day, "sunrise" | "sunset"> | undefined, now: Date, fallback = true): boolean {
  if (!day?.sunrise || !day.sunset) return fallback;
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return hm >= day.sunrise && hm < day.sunset;
}
