import { assert, test } from "./t.mts";
import { fetchForecast } from "../src/lib/forecast.ts";

/** An Open-Meteo answer for one day, with hourly rain: 1, 2, 4 and 8 mm from 08:00 to 11:00 (local). */
const answer = (offsetSeconds: number) => ({
  utc_offset_seconds: offsetSeconds,
  current: { temperature_2m: 6, weather_code: 61, wind_speed_10m: 12, is_day: 1 },
  daily: { time: ["2026-12-05"], weather_code: [61], temperature_2m_max: [8], temperature_2m_min: [2], precipitation_probability_max: [80], precipitation_sum: [15], sunrise: ["2026-12-05T08:40"], sunset: ["2026-12-05T16:28"], sunshine_duration: [3600], daylight_duration: [28000] },
  hourly: { time: ["2026-12-04T23:00", "2026-12-05T08:00", "2026-12-05T09:00", "2026-12-05T10:00", "2026-12-05T11:00"], precipitation: [5, 1, 2, 4, 8] },
});

async function at(utc: string, offsetSeconds: number) {
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  globalThis.fetch = (async () => new Response(JSON.stringify(answer(offsetSeconds)))) as typeof fetch;
  Date.now = () => Date.parse(utc);
  try {
    return await fetchForecast(52.35, 4.89);
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
}

test("forecast: rain so far is today's hours before now, in the place's own time", async () => {
  // 09:30 UTC is 10:30 in Amsterdam (UTC+1): the 08:00 and 09:00 hours have passed, not 10:00.
  assert.equal((await at("2026-12-05T09:30:00Z", 3600)).days[0].rainSoFarMm, 3);
  // The same moment at a place on UTC: only 08:00 has passed.
  assert.equal((await at("2026-12-05T09:30:00Z", 0)).days[0].rainSoFarMm, 1);
  // Yesterday's rain never counts, and later days carry no "so far".
  const f = await at("2026-12-05T23:30:00Z", 0);
  assert.equal(f.days[0].rainSoFarMm, 15);
  assert.equal(f.days[0].sunset, "16:28");
});

test("forecast: a failed answer is an error, not an empty forecast", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("busy", { status: 503 })) as typeof fetch;
  try {
    await assert.rejects(() => fetchForecast(52.35, 4.89));
  } finally {
    globalThis.fetch = realFetch;
  }
});
