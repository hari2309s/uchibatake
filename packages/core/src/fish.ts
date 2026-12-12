import type { Fish } from "@uchibatake/content";
import { addDays } from "./dates.ts";
import type { FishStock, Space, WaterCheck, WaterKind } from "./types.ts";

/*
 * Fish, in rules (FI03–FI09). Every threshold is FAO 589's (Small-scale aquaponic
 * food production, 2014) unless it says otherwise; docs/fish/phase0-sources.md
 * has the sections. Words are plain and calm: attention is said in words, never colour.
 */

export const WATER_KIND_NAMES: Record<WaterKind, string> = { pond: "Pond", tub: "Tub", "tub-plants": "Tub with plants on top" };

/** L × W × D in cm ÷ 1000, rounded to a friendly figure (FI03's litres helper). */
export function litresOf(lengthCm: number, widthCm: number, depthCm: number): number {
  const l = (lengthCm * widthCm * depthCm) / 1000;
  if (!(l > 0)) return 0;
  return l < 100 ? Math.round(l / 5) * 5 : Math.round(l / 10) * 10;
}

/** A low stocking density for families: 1–5 kg of fish per 1,000 L (FAO 589 §4.5.4), so at most 5. */
export const LOW_DENSITY_KG_PER_1000L = 5;

/** How many fish of this kind the water can hold when they're grown, at the low density. */
export function fishFor(litres: number, fish: Pick<Fish, "harvestG">): number {
  return Math.max(0, Math.floor((litres * LOW_DENSITY_KG_PER_1000L) / 1000 / (fish.harvestG / 1000)));
}

/** "300 litres · plants on top · air pump" (FI07). */
export function waterLine(space: Pick<Space, "water">): string {
  const w = space.water;
  if (!w) return "";
  return [w.litres ? `${w.litres.toLocaleString("en-GB")} litres` : null, w.kind === "tub-plants" ? "plants on top" : null, w.depth_cm ? `${w.depth_cm} cm deep` : null, w.pump === "yes" ? "air pump" : null].filter(Boolean).join(" · ");
}

/** Tap water: let it stand about 2 days so the chlorine goes (FAO 589 §3.4.3: "upwards of 48 hours"). */
export const STAND_DAYS = 2;
/** While the water settles, check every 2–3 days (FAO 589 §5.4). */
export const SETTLING_CHECK_DAYS = 3;
/** Settling takes about 25–40 days, up to two months in cool water (FAO 589 §5.4). */
export const SETTLING_DAYS: [number, number] = [25, 40];

/** Day of settling (1 = the day it was filled), or null before it's filled. */
export function settlingDay(space: Pick<Space, "water">, today: string): number | null {
  const on = space.water?.filled_on;
  if (!on || on > today) return null;
  return Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${on}T12:00:00Z`)) / 86_400_000) + 1;
}

/**
 * Ready for fish (FAO 589 §5.4): "nitrate level is steadily increasing, the nitrite level
 * is 0 mg/litre and the ammonia level is less than 1 mg/litre". Two checks in a row
 * (on different days) with nitrite 0 and ammonia under 1, the nitrate higher the second time.
 */
export function waterReady(checks: WaterCheck[]): boolean {
  const done = checks.filter((c) => !c.deleted_at && c.ammonia !== null && c.nitrite !== null && c.nitrate !== null).sort((a, b) => a.on.localeCompare(b.on) || a.updated_at - b.updated_at);
  if (done.length < 2) return false;
  // The last check of each day counts: a rise means over days, not two tests in one afternoon.
  const byDay = [...new Map(done.map((c) => [c.on, c])).values()];
  if (byDay.length < 2) return false;
  const [prev, last] = byDay.slice(-2);
  const good = (c: WaterCheck) => c.nitrite === 0 && c.ammonia! < 1;
  return good(prev) && good(last) && last.nitrate! > prev.nitrate!;
}

export type Reading = { key: "temp" | "ammonia" | "nitrite" | "nitrate" | "ph"; name: string; value: number; attention: boolean; meaning: string };

const SWAP = "Swap some of the water for rainwater, or tap water left to stand for 2 days.";

/**
 * What each number means (FI08), for settling water or water with fish in it.
 * The action, when there is one, is the first reading that needs attention's meaning.
 */
export function readCheck(check: WaterCheck, opts: { settling: boolean; plantsOnTop: boolean; fish?: Pick<Fish, "limits" | "survives" | "best"> | null }): Reading[] {
  const out: Reading[] = [];
  const { settling, plantsOnTop, fish } = opts;
  if (check.temp !== null) {
    const f = fish;
    const cold = f && check.temp < f.survives[0];
    const hot = f && check.temp > f.survives[1];
    out.push({ key: "temp", name: "Temperature", value: check.temp, attention: !!(cold || hot), meaning: cold ? "Colder than they can live in" : hot ? "Warmer than they can live in" : f && check.temp >= f.best[0] && check.temp <= f.best[1] ? "Just right for them" : "Fine" });
  }
  if (check.ammonia !== null) {
    if (settling) {
      // Target 1–2 mg/L while settling; over 3, swap water to dilute it (§5.4).
      const a = check.ammonia;
      out.push({ key: "ammonia", name: "Ammonia", value: a, attention: a > 3, meaning: a > 3 ? `Too much for the helpers. ${SWAP}` : a >= 1 ? "Feeding the helpers, as it should" : "Low. Fine near the end of settling" });
    } else {
      const lim = fish?.limits.ammonia ?? 1;
      const a = check.ammonia;
      out.push({ key: "ammonia", name: "Ammonia", value: a, attention: a >= lim, meaning: a >= lim ? `Harmful at this level. ${SWAP} Check again in 2–3 days.` : a > 0 ? "A little. Settled water should be close to zero" : "All fine" });
    }
  }
  if (check.nitrite !== null) {
    const n = check.nitrite;
    if (settling) out.push({ key: "nitrite", name: "Nitrite", value: n, attention: false, meaning: n > 0 ? "Rising and falling while it settles" : "None. A good sign" });
    else {
      const lim = fish?.limits.nitrite ?? 1;
      out.push({ key: "nitrite", name: "Nitrite", value: n, attention: n >= lim, meaning: n >= lim ? `Harmful at this level. ${SWAP} Check again in 2–3 days.` : n > 0 ? "A little. Settled water should be close to zero" : "All fine" });
    }
  }
  if (check.nitrate !== null) {
    const n = check.nitrate;
    // Fish tolerate more than 400 mg/L (§7.3.1); with plants on top, 5–150 (Table 3.2).
    const high = plantsOnTop ? n > 150 : n > 400;
    out.push({ key: "nitrate", name: "Nitrate", value: n, attention: !settling && high, meaning: high && !settling ? `High. ${SWAP}` : plantsOnTop ? "Fine · the plants use this" : "All fine" });
  }
  if (check.ph !== null) {
    // Fish do best at 6.5–8.5 (§7.3.2); with plants on top, 6–7 (Table 3.2).
    const [lo, hi] = plantsOnTop ? [6, 7] : [6.5, 8.5];
    const p = check.ph;
    out.push({ key: "ph", name: "pH", value: p, attention: p < lo || p > hi, meaning: p < lo ? "Low. Change it slowly: sudden changes harm fish" : p > hi ? "High. Change it slowly: sudden changes harm fish" : "Just right" });
  }
  return out;
}

/** The next check while settling: every 3 days from the last one (or from filling). */
export function nextSettlingCheck(space: Pick<Space, "water">, checks: WaterCheck[]): string | null {
  const last = checks.filter((c) => !c.deleted_at).map((c) => c.on).sort().pop() ?? space.water?.filled_on ?? null;
  return last ? addDays(last, SETTLING_CHECK_DAYS) : null;
}

/** "6 common carp" for a space's list row, or null before any fish are home (FI16b). */
export function fishLine(fish: FishStock[], spaceId: string, nameOf: (id: string) => string | undefined): string | null {
  const home = fish.filter((f) => f.space_id === spaceId && f.status === "home" && !f.deleted_at);
  if (!home.length) return null;
  return home.map((f) => `${f.count} ${(nameOf(f.fish_id) ?? "fish").toLowerCase()}`).join(", ");
}

/** The water's temperature now: the newest check with one, if it's from the last 7 days. Feeding goes by the water, not the air (POND-FEED). */
export function waterTempNow(checks: WaterCheck[], today: string): number | null {
  const since = addDays(today, -7);
  const c = checks.filter((x) => x.temp !== null && x.on >= since && x.on <= today).sort((a, b) => (a.on < b.on ? 1 : -1))[0];
  return c ? c.temp : null;
}

export type Feeding = { band: "feeding" | "slow" | "resting" | "unknown"; title: string; line: string };

/**
 * Today's feeding, from the water's temperature (POND-FEED: cut back below about 10°, stop below
 * about 5°) and FAO 589 §7.2 (they eat what they need in about 30 minutes; take out what's left).
 */
export function feedingToday(waterC: number | null): Feeding {
  if (waterC === null) return { band: "unknown", title: "Take the water's temperature first", line: "Feeding goes by the water, not the air. A thermometer in the water for a minute is enough." };
  if (waterC < 5) return { band: "resting", title: "No food today", line: "Below about 5° they rest and stop eating. Food left in the water only spoils it." };
  if (waterC < 10) return { band: "slow", title: "A little food, now and then", line: "Below about 10° they eat little. Give a small pinch, and only if they come up for it." };
  return { band: "feeding", title: "Feed them today", line: "Give what they finish. After 30 minutes, take out anything left: uneaten food spoils the water." };
}

/** Days since the newest water check, or null when there's none. */
export function daysSinceCheck(checks: WaterCheck[], today: string): number | null {
  const last = checks.map((c) => c.on).filter((on) => on <= today).sort().at(-1);
  if (!last) return null;
  return Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`)) / 86_400_000);
}

/** FAO 589 §8.5.2: water tests once a week once the fish are in. */
export const CHECK_EVERY_DAYS = 7;

/**
 * Pond jobs for a frost or heat notice (FI10), for water spaces with fish in them.
 * Frost: RHS pond care ("never smash the ice"; a floating ball delays freezing; melt a hole with a hot pan).
 * Heat: RHS (keep the water oxygenated in hot weather; top up with rainwater) and FAO 589 §3.4 (warm water holds less oxygen).
 */
export function pondNoticeJobs(kind: "frost" | "heat" | "rain", spaces: Space[], fish: FishStock[]): string[] {
  const ponds = spaces.filter((s) => s.type === "water" && fish.some((f) => f.status === "home" && f.space_id === s.id));
  if (!ponds.length) return [];
  const one = ponds.length === 1 ? ponds[0].name.toLowerCase() : "ponds";
  if (kind === "frost") return [`If the ${one} ices over, melt a hole with a hot pan. Never smash the ice`];
  if (kind === "heat") return ponds.some((s) => s.water?.pump === "yes") ? [`Keep the air pump running in the ${one} tonight`] : [`Top up the ${one} with rainwater if it's low`];
  return [];
}
