import { cropById, type ProtectionId } from "@uchibatake/content";
import { formatDay, parseIsoDate } from "./dates.ts";
import { deg, durationWords, type Forecast } from "./forecast.ts";
import { pondNoticeJobs } from "./fish.ts";
import type { FishStock, Notice, Planting, Reminder, Space, Task } from "./types.ts";
import { listWords } from "./words.ts";
import { FROST_AT, lowAfter } from "./night.ts";

/*
 * What the forecast means for this family's plants, as plain rules anyone
 * can check: thresholds on the forecast, applied to what's actually growing
 * where. Notices (霜 暑 雨) and their jobs come from here; seasons don't.
 * The night's jobs (the fleece, closing a cold frame) are in night.ts, re-exported here.
 */

export { CLOSE_AT, closeWords, fleeceWords, forecastMayChange, freshTask, FROST_AT, lowAfter, taskStands, taskStandsAt } from "./night.ts";
export const HEAT_AT = 30; // °C, today's high
export const HEAVY_RAIN_MM = 15; // mm today
export const RAINED_MM = 5; // mm today: enough that outdoor pots don't need watering
export const OUTDOOR = (s: Space | undefined) => !!s && (s.type === "balcony" || s.type === "backyard");

/** Tender: a warm-season crop, or one whose RHS dates only open after mid-May (planted out after the last frosts), e.g. basil, tomatoes. */
function tender(cropId: string | null): boolean {
  const c = cropId ? cropById(cropId) : undefined;
  if (c?.timing) return c.timing.season === "warm";
  const w = c?.windows.temperate;
  const starts = [...(w?.sow ?? []), ...(w?.plantOut ?? [])].map((x) => x.from);
  return starts.length > 0 && starts.every((s) => s >= "05-15" && s <= "07-31");
}

const nameOf = (p: Planting) => (p.nickname ?? (p.crop_id ? cropById(p.crop_id)?.name : p.own_name) ?? "plants").toLowerCase();
const weekday = (iso: string) => formatDay(iso, { weekday: "long" });

export interface Reading {
  frostTonight: boolean;
  /** Index of the first day whose night freezes (0 = tonight), or -1. */
  frostNight: number;
  heatToday: boolean;
  heavyRainToday: boolean;
  /** Rain that has already fallen today (not just forecast). */
  rainedToday: boolean;
  rainDueToday: boolean;
  low: number;
}

export function read(f: Forecast): Reading {
  // Tonight's low is tomorrow morning's minimum.
  const nights = f.days.slice(1).map((d) => d.lo);
  const frostNight = nights.findIndex((lo) => lo <= FROST_AT);
  const today = f.days[0];
  return {
    frostTonight: frostNight === 0,
    frostNight,
    heatToday: !!today && today.hi >= HEAT_AT,
    heavyRainToday: !!today && today.rainMm >= HEAVY_RAIN_MM,
    rainedToday: !!today && (today.rainSoFarMm ?? 0) >= RAINED_MM,
    rainDueToday: !!today && today.rainMm >= RAINED_MM,
    low: f.days[1]?.lo ?? today?.lo ?? 0,
  };
}

/**
 * Does the newest forecast still say what this notice warns of? Notices the rules make (ids "weather:…")
 * are made once a day and kept, so the family's ticks stay; a later forecast can call the frost (heat, heavy
 * rain) off. Shown only while it still says so, they never sit beside "No frost this week", and they come
 * back, ticks and all, if it says so again. Nothing is written, so family phones with older forecasts can't
 * disagree about it. Other notices (the demo's story), or no forecast for that day: shown.
 */
export function noticeStands(n: Pick<Notice, "id" | "kind" | "for_date">, f: Forecast | null | undefined): boolean {
  if (!f || !n.id.startsWith("weather:")) return true;
  // A kept forecast from an earlier day: read from the notice's own day. One that doesn't reach it (or, for
  // frost, the morning after: tonight's low is that day's) can't say, so the notice stands.
  const days = f.days.filter((d) => d.date >= n.for_date);
  if (days[0]?.date !== n.for_date || (n.kind === "frost" && !days[1])) return true;
  const r = read({ ...f, days });
  return n.kind === "frost" ? r.frostTonight : n.kind === "heat" ? r.heatToday : r.heavyRainToday;
}

/**
 * A rule-made notice the newest forecast has called off, in calm words: for the notice screen (opened from
 * an older note) and the follow-up to a frost warning already sent. Null while it stands, or when the
 * forecast can't say.
 */
export function calledOffWords(n: Pick<Notice, "id" | "kind" | "for_date">, f: Forecast | null | undefined, units: "C" | "F" | undefined): { title: string; body: string } | null {
  if (!f || noticeStands(n, f)) return null;
  const nothing = "Nothing more needs doing for it.";
  if (n.kind === "frost") {
    const low = lowAfter(n.for_date, f);
    return { title: "No frost tonight after all", body: `The forecast has warmed up: down to ${low === null ? "above freezing" : deg(low, units)}. ${nothing}` };
  }
  return n.kind === "heat" ? { title: "Not so hot today after all", body: `The forecast has cooled down. ${nothing}` } : { title: "Less rain tonight after all", body: `The forecast has eased off. ${nothing}` };
}

/** What the notice screen says at the top ("Frost tonight"), and its reminder. (Home's and Reminders' rows say "Heavy rain", as designed.) */
export const noticeTitle = (kind: Notice["kind"]) => (kind === "frost" ? "Frost tonight" : kind === "heat" ? "Hot today" : "Heavy rain tonight");

/**
 * A rule-made notice with the newest forecast's numbers: made once a day, it keeps the low it was made with,
 * and a later forecast can deepen the frost (−1° when made, −6° now). Shown as the forecast says now; when
 * it can't say, as made. Nothing is written (as noticeStands). Other notices (the demo's story): as they are.
 */
export function freshNotice<N extends Pick<Notice, "id" | "kind" | "for_date" | "low" | "high">>(n: N, f: Forecast | null | undefined): N {
  // Called off: its numbers stay as made (it isn't shown as standing; see calledOffWords).
  if (!f || !n.id.startsWith("weather:") || !noticeStands(n, f)) return n;
  if (n.kind === "frost") {
    const low = lowAfter(n.for_date, f);
    return low === null || Math.round(low) === n.low ? n : { ...n, low: Math.round(low) };
  }
  const hi = n.kind === "heat" ? f.days.find((d) => d.date === n.for_date)?.hi : undefined;
  return hi === undefined || Math.round(hi) === n.high ? n : { ...n, high: Math.round(hi) };
}

/**
 * The notice a reminder was made from (the notice's "Remind me at …"): by its link, or, made before
 * reminders kept one, by its words ("Frost tonight: 3 things before dark") on the notice's own day.
 */
export function reminderNotice<N extends Pick<Notice, "id" | "kind" | "for_date">>(r: Pick<Reminder, "title" | "on" | "notice_id">, notices: N[]): N | undefined {
  if (r.notice_id) return notices.find((n) => n.id === r.notice_id);
  const kind = (["frost", "heat", "rain"] as const).find((k) => r.title.startsWith(`${noticeTitle(k)}: `) && / things? before dark$/.test(r.title));
  return kind ? notices.find((n) => n.kind === kind && n.for_date === r.on) : undefined;
}

/**
 * A reminder made from a notice, as things are now: shown (and its note sent) only while the notice still
 * stands and has something left to do, and saying how many things are left now, not when it was made.
 * Null when it isn't a notice's reminder (or its notice is gone), so it's an ordinary reminder.
 */
export function noticeReminder(r: Pick<Reminder, "title" | "on" | "notice_id">, notices: Notice[], f: Forecast | null | undefined): { stands: boolean; title: string } | null {
  const n = reminderNotice(r, notices.filter((x) => !x.deleted_at));
  if (!n) return null;
  const left = n.checklist.filter((c) => !c.done_at).length;
  return { stands: noticeStands(n, f) && left > 0, title: `${noticeTitle(n.kind)}: ${left} ${left === 1 ? "thing" : "things"} before dark` };
}

/** The jobs for a notice, only the ones that apply to what's growing (empty: no notice). */
export function noticeJobs(kind: Notice["kind"], plantings: Planting[], spaces: Space[], fish: FishStock[] = []): string[] {
  const growing = plantings.filter((p) => p.status === "growing");
  const where = (p: Planting) => spaces.find((s) => s.id === p.space_id);
  const outside = growing.filter((p) => OUTDOOR(where(p)));
  const hasBalcony = outside.some((p) => where(p)?.type === "balcony");
  const greenhouse = spaces.some((s) => s.type === "greenhouse" && growing.some((p) => p.space_id === s.id));
  // Microclimates (MC08a): a space's own shelter comes first.
  const sheltered = (id: ProtectionId) => spaces.filter((s) => s.shelter?.protections.includes(id) && growing.some((p) => p.space_id === s.id));
  const coldFrames = sheltered("cold-frame");
  const cloches = sheltered("cloche");
  const fleeced = sheltered("fleece");
  const jobs: string[] = [];
  if (kind === "frost") {
    // Tender plants first: that job matters most and must never be cut by the three-job limit.
    const soft = outside.filter((p) => tender(p.crop_id));
    if (soft.length) jobs.push(`Bring the ${listWords([...new Set(soft.map(nameOf))])} in, or against the house wall`);
    if (coldFrames.length) jobs.push(coldFrames.length === 1 ? "Close the cold frame lid" : "Close the cold frame lids");
    if (cloches.length) jobs.push("Check the cloches are on and weighted down");
    if (fleeced.length) jobs.push(`Lay fleece over the plants in the ${listWords(fleeced.map((s) => s.name.toLowerCase()))}`);
    const young = outside.filter((p) => !tender(p.crop_id) && Date.now() - parseIsoDate(p.started_on).getTime() < 42 * 86_400_000);
    if (young.length) jobs.push(`Fleece over the young ${listWords([...new Set(young.map(nameOf))])}`);
    if (hasBalcony) jobs.push("Move the balcony pots against the wall");
    if (greenhouse) jobs.push("Close the greenhouse vents before dark");
  } else if (kind === "heat") {
    if (coldFrames.length) jobs.push(coldFrames.length === 1 ? "Open the cold frame lid" : "Open the cold frame lids");
    if (outside.length) jobs.push("Water deeply early tomorrow, not in the heat of the day");
    if (hasBalcony) jobs.push("Move the pots out of the afternoon sun");
    if (greenhouse) jobs.push("Open the greenhouse vents wide");
  } else {
    if (hasBalcony) jobs.push("Tip out the saucers after the rain");
    if (outside.length) jobs.push("Raise pots onto bricks so the water drains away");
  }
  // Fish (FI10): the pond's one job keeps its place within the three.
  const pond = pondNoticeJobs(kind, spaces, fish);
  return [...jobs.slice(0, 3 - pond.length), ...pond];
}

/** One line for Home's weather row (02 Home's "advice"). */
export function adviceLine(f: Forecast, r: Reading, hasOutdoor: boolean, units?: "C" | "F"): string {
  let a: string;
  if (r.frostTonight) a = `Frost tonight, down to ${deg(r.low, units)}.${hasOutdoor ? " Have the fleece ready before dark." : ""}`;
  else if (r.frostNight > 0) a = `Mild for now, but frost is coming on ${weekday(f.days[r.frostNight].date)} night.${hasOutdoor ? " Keep the fleece by the door." : ""}`;
  else if (r.heatToday) a = `Hot today. Water early, and again at dusk if the pots feel light.`;
  else a = hasOutdoor ? "No frost this week. Everything outside can stay uncovered." : "No frost this week.";
  if (r.rainedToday && hasOutdoor) a += " No watering outside today. The rain has it.";
  else if (r.rainDueToday && hasOutdoor) a += " Rain is due today: feel the pots before you water.";
  return a;
}

/** "What it means for your plants" (03 Weather): three numbered lines. */
export function meanings(f: Forecast, r: Reading, hasOutdoor: boolean, units?: "C" | "F"): { t: string; x: string }[] {
  const rainy = f.days.filter((d) => d.rainChance >= 60).length;
  const frost =
    r.frostNight >= 0
      ? { t: `Frost ${r.frostNight === 0 ? "tonight" : `on ${weekday(f.days[r.frostNight].date)} night`}`, x: `Down to ${deg(f.days[r.frostNight + 1].lo, units)}.${hasOutdoor ? " Fleece over young and tender plants outside." : ""}` }
      : { t: "No frost this week", x: hasOutdoor ? "Everything outside can stay uncovered." : "Nothing to cover." };
  const rain = rainy
    ? { t: `Rain on ${rainy} ${rainy === 1 ? "day" : "days"}`, x: hasOutdoor ? "Skip watering outside on those days, and tip out the saucers afterwards." : "The windowsill still needs its water." }
    : { t: "A dry week", x: hasOutdoor ? "Water outside once or twice, in the morning." : "Keep the indoor pots to their usual rhythm." };
  const light = { t: `${durationWords(f.days[0].daylight)} of daylight`, x: f.days[0].daylight < 10 * 3600 ? "Things grow slowly now, and that's normal." : "Long days: things grow fast." };
  return [frost, rain, light];
}
