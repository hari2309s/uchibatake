import { addDays, parseIsoDate } from "@uchibatake/core/dates";
import { weatherWords } from "@uchibatake/core/climate";
import type { Day, Forecast } from "@uchibatake/core/forecast";
import { roughArea } from "@uchibatake/core/place";
import { DEMO_AREA } from "./place";

/*
 * The demo's own week of weather, so it agrees with its story: a frost tonight down to −2° (the story's
 * notice, seed.ts), the first frosts of late autumn in De Pijp, then milder and wetter. Without it the
 * weather row read Amsterdam's real forecast, and on a mild day said "No frost this week" right beside
 * the story's "Frost tonight". Not fetched: nothing is sent anywhere for the demo's weather, and the week
 * page says it's the demo's own.
 *
 * Late November's light in Amsterdam: sunrise about 08:20, sunset about 16:35 (8 h 15 min of daylight).
 */

const WEEK: Pick<Day, "code" | "hi" | "lo" | "rainChance" | "rainMm" | "sunshine">[] = [
  { code: 2, hi: 5, lo: 1, rainChance: 10, rainMm: 0, sunshine: 3 * 3600 }, // today: bright, cold
  { code: 0, hi: 4, lo: -2, rainChance: 0, rainMm: 0, sunshine: 5 * 3600 }, // the frosty, clear morning after tonight
  { code: 1, hi: 6, lo: -1, rainChance: 5, rainMm: 0, sunshine: 4 * 3600 },
  { code: 3, hi: 7, lo: 2, rainChance: 20, rainMm: 0, sunshine: 3600 },
  { code: 45, hi: 8, lo: 4, rainChance: 20, rainMm: 0, sunshine: 0 },
  { code: 53, hi: 9, lo: 5, rainChance: 60, rainMm: 2, sunshine: 0 },
  { code: 63, hi: 7, lo: 3, rainChance: 80, rainMm: 6, sunshine: 1800 },
];

/** The story's forecast for the week starting `today`, the same all day (so it's read once). */
export function storyForecast(today: string): Forecast {
  const at = parseIsoDate(today);
  at.setHours(7, 0, 0, 0);
  const area = roughArea(DEMO_AREA.lat, DEMO_AREA.lon);
  return {
    at: at.getTime(),
    lat: area.lat,
    lon: area.lon,
    now: { tempC: 4, words: weatherWords(2), windKmh: 9, code: 2 },
    days: WEEK.map((d, i) => ({ ...d, date: addDays(today, i), words: weatherWords(d.code), sunrise: "08:20", sunset: "16:35", daylight: 29_700 })),
  };
}
