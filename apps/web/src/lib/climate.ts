import { roughArea } from "@uchibatake/core/place";
import { summarise, weatherWords, type ClimateSummary, type Daily } from "@uchibatake/core/climate";

/*
 * What the location step (01 Location) shows, fetched once for the rough area
 * (coordinates rounded to about 1 km before anything leaves the phone):
 * - the place's name: OpenStreetMap Nominatim reverse lookup;
 * - the weather right now: Open-Meteo forecast;
 * - the climate: 30 years (1991–2020) of daily history from Open-Meteo's
 *   archive, summarised into monthly normals and typical frost dates.
 */

export interface PlaceName {
  name: string;
  detail: string | null;
  /** ISO 3166 alpha-2, upper case. */
  country: string | null;
}

/** Neighbourhood and town for a rough area. Null if the lookup fails. */
export async function nameArea(lat: number, lon: number, signal?: AbortSignal): Promise<PlaceName | null> {
  const a = roughArea(lat, lon);
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${a.lat}&lon=${a.lon}&zoom=14&addressdetails=1&accept-language=en`;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const addr = ((await res.json()) as { address?: Record<string, string> }).address ?? {};
  const town = addr.city ?? addr.town ?? addr.village ?? addr.municipality ?? null;
  const name = addr.suburb ?? addr.neighbourhood ?? addr.quarter ?? addr.city_district ?? town;
  if (!name) return null;
  return { name, detail: [town !== name ? town : null, addr.country].filter(Boolean).join(", ") || null, country: addr.country_code?.toUpperCase() ?? null };
}

export interface WeatherNow {
  tempC: number;
  words: string;
}

export async function weatherNow(lat: number, lon: number, signal?: AbortSignal): Promise<WeatherNow> {
  const a = roughArea(lat, lon);
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}&current=temperature_2m,weather_code&timezone=auto`, { signal });
  if (!res.ok) throw new Error("forecast unavailable");
  const j = (await res.json()) as { current: { temperature_2m: number; weather_code: number } };
  return { tempC: j.current.temperature_2m, words: weatherWords(j.current.weather_code) };
}

/** How long Open-Meteo's per-minute limit asks us to wait (shortened in tests). */
export const LIMIT_WAIT = { ms: 61_000 };

/** Areas read, or being read, while this page is open (memory only: gone on reload, never saved). */
const read = new Map<string, Promise<ClimateSummary>>();

/** Waits, unless the reading is called off first. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const stop = () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Open-Meteo's 429 for its per-minute limit ("Minutely API request limit exceeded"), not the hourly or daily one. */
async function minuteLimit(res: Response): Promise<boolean> {
  if (res.status !== 429) return false;
  const body = (await res.json().catch(() => null)) as { reason?: string } | null;
  return /minutely/i.test(body?.reason ?? "");
}

/**
 * Thirty years of a rough area's weather, summarised. Open-Meteo counts a request this long as
 * many, so a few towns in a minute reach its per-minute limit. A caller that can say so (`onWait`:
 * the welcome page) waits the minute and reads again, twice at most; others fail at once, as before.
 * The same area, read or being read, is asked for once.
 */
export async function climateFor(lat: number, lon: number, signal?: AbortSignal, onWait?: () => void): Promise<ClimateSummary> {
  const a = roughArea(lat, lon);
  const key = `${a.lat},${a.lon}`;
  const known = read.get(key);
  if (known) {
    try {
      return await known;
    } catch (e) {
      // Its own reader called it off (or it failed): read it here, unless this one is called off too.
      if (signal?.aborted) throw e;
    }
  }
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${a.lat}&longitude=${a.lon}&start_date=1991-01-01&end_date=2020-12-31&daily=temperature_2m_mean,temperature_2m_min,temperature_2m_max,precipitation_sum&timezone=auto`;
  const reading = (async () => {
    for (let tries = 0; ; tries++) {
      const res = await fetch(url, { signal });
      if (onWait && tries < 2 && (await minuteLimit(res))) {
        onWait();
        await pause(LIMIT_WAIT.ms, signal);
        continue;
      }
      if (!res.ok) throw new Error("climate unavailable");
      return summarise(a.lat, ((await res.json()) as { daily: Daily }).daily);
    }
  })();
  read.set(key, reading);
  reading.catch(() => read.get(key) === reading && read.delete(key));
  return reading;
}
