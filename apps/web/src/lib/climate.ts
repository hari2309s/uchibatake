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

export async function climateFor(lat: number, lon: number, signal?: AbortSignal): Promise<ClimateSummary> {
  const a = roughArea(lat, lon);
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${a.lat}&longitude=${a.lon}&start_date=1991-01-01&end_date=2020-12-31&daily=temperature_2m_mean,temperature_2m_min,temperature_2m_max,precipitation_sum&timezone=auto`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("climate unavailable");
  return summarise(a.lat, ((await res.json()) as { daily: Daily }).daily);
}
