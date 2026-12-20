import { deg, type Forecast } from "./forecast.ts";
import type { Task } from "./types.ts";

/*
 * The jobs one night's forecast makes (the fleece before a frost, closing a cold frame or cloches on a
 * near-frost), and whether a newer forecast still has them. Kept apart from the rest of the weather rules
 * (weather.ts, which re-exports all of this) because it needs no crop data: the service worker's
 * closed-app note uses it (notes.ts), and stays small.
 */

export const FROST_AT = 0; // °C, tonight's low
/** A sheltered space is closed before dark when the night drops to this or lower, but not to a frost (°C). */
export const CLOSE_AT = 2;

/**
 * The night's low after a given day (that day's "tonight": the next morning's minimum), from the newest
 * forecast; null when it can't say (no forecast, or it doesn't reach that day and the morning after).
 */
export function lowAfter(day: string, f: Forecast | null | undefined): number | null {
  const days = f?.days.filter((d) => d.date >= day) ?? [];
  return days[0]?.date === day && days[1] ? days[1].lo : null;
}

/** The words of the jobs the night's forecast makes, so a job made from an earlier forecast reads as the newest one. */
export const fleeceWords = (low: number) => ({ detail: `Frost tonight, down to ${deg(low, "C")}.`, why: `The forecast says ${deg(low, "C")} tonight.`, temp_c: low });
export const closeWords = (low: number) => ({ detail: `It drops to ${deg(low, "C")} tonight.`, temp_c: low });

/** A job one night's forecast made, and that night. */
function nightJob(t: Pick<Task, "rule_key">): { kind: "fleece" | "close"; day: string } | null {
  const m = t.rule_key?.match(/^(?:weather:(fleece)|shelter:(close):[^:]+):(\d{4}-\d{2}-\d{2})$/);
  return m ? { kind: m[1] ? "fleece" : "close", day: m[3] } : null;
}

/** A job a forecast can still call off or change (a night's job, not yet done): it waits until the forecast is read. */
export const forecastMayChange = (t: Pick<Task, "rule_key" | "done_at">) => !t.done_at && nightJob(t) !== null;

/**
 * Does a job a night's forecast made still hold, given that night's low as forecast now (null: can't say)?
 * The fleece job while it's a frost; closing a shelter while the night is 2° or colder. (On a frost night
 * the frost notice may ask for it too, but it keeps only three jobs and may leave the cloches out: asked
 * twice is better than not at all.) Once done, it's the family's 済 and always shows.
 */
export function taskStandsAt(t: Pick<Task, "rule_key" | "done_at">, low: number | null): boolean {
  const job = nightJob(t);
  if (!job || t.done_at || low === null) return true;
  return job.kind === "fleece" ? low <= FROST_AT : low <= CLOSE_AT;
}

/**
 * The same, read from the newest forecast: a job made from an earlier forecast is shown only while the
 * newest still says so (a frost called off, a near-frost gone mild). Nothing is written, so family phones
 * with older forecasts can't disagree about it.
 */
export function taskStands(t: Pick<Task, "rule_key" | "done_at">, f: Forecast | null | undefined): boolean {
  const job = nightJob(t);
  return !job || taskStandsAt(t, lowAfter(job.day, f));
}

/**
 * A night's job with the newest forecast's low in its words ("down to −6°", not the −1° it was made with),
 * while it still stands. Called off, its words stay as made: it isn't shown as standing (the job's page
 * says it's been called off), and "Frost tonight, down to 3°" would say two things at once.
 */
export function freshTask<T extends Pick<Task, "rule_key" | "done_at" | "detail" | "why" | "temp_c">>(t: T, f: Forecast | null | undefined): T {
  const job = nightJob(t);
  if (!job || t.done_at) return t;
  const low = lowAfter(job.day, f);
  if (low === null || low === t.temp_c || !taskStandsAt(t, low)) return t;
  return { ...t, ...(job.kind === "fleece" ? fleeceWords(low) : closeWords(low)) };
}
