import { roughArea, type Place } from "@uchibatake/core/place";

/** Town search (Open-Meteo geocoding); the rough-area helpers and the Place shape are in @uchibatake/core/place. */
interface GeoResult {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
  country_code?: string;
}

/** Town search (Open-Meteo geocoding: free, no key; only the typed text is sent). */
export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=5&language=en&format=json`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("geocoding unavailable");
  const json = (await res.json()) as { results?: GeoResult[] };
  return (json.results ?? []).map((r) => ({
    name: r.name,
    detail: [r.admin1, r.country].filter(Boolean).join(", ") || null,
    country: r.country_code?.toUpperCase() ?? null,
    ...roughArea(r.latitude, r.longitude),
  }));
}
