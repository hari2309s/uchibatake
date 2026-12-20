import { addDays } from "./dates.ts";
import { deg } from "./forecast.ts";
import { tasksForDay } from "./queries.ts";
import type { Notice, Settings, Task } from "./types.ts";
import { taskStandsAt } from "./night.ts";

/*
 * Gentle notes (M05), in words: the daily note and the frost warning. The same
 * words and rules whether the note comes from the open app (apps/web/src/lib/notify.ts)
 * or from the service worker while the app is closed (apps/web/src/sw/sw.ts).
 */

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** "HH:MM" as minutes since midnight. */
export const clockMinutes = minutes;

/** Quiet hours wrap midnight (21:00 to 07:00). */
export function isQuiet(now: Date, q: Settings["quietHours"]): boolean {
  const m = now.getHours() * 60 + now.getMinutes();
  const from = minutes(q.from);
  const to = minutes(q.to);
  return from <= to ? m >= from && m < to : m >= from || m < to;
}

/** The jobs still open today: the ones Home shows, not done. */
export const openToday = (tasks: Task[], today: string): Task[] => tasksForDay(tasks, today).filter((t) => !t.done_at);

/** The daily note's line about the jobs ("One small thing: water the windowsill."), or null when there are none. */
export function jobsLine(open: Pick<Task, "title">[]): string | null {
  if (!open.length) return null;
  if (open.length === 1) {
    const t = open[0].title;
    return `One small thing: ${t.charAt(0).toLowerCase()}${t.slice(1)}.`;
  }
  return `${open.length} small things today. No rush.`;
}

/** The jobs still open over the coming week, today included (each once). */
export function openThisWeek(tasks: Task[], today: string): Task[] {
  const seen = new Map<string, Task>();
  for (let i = 0; i < 7; i++) for (const t of tasksForDay(tasks, addDays(today, i))) if (!t.done_at) seen.set(t.id, t);
  return [...seen.values()];
}

/** The weekly note's line, or null when the week is empty. */
export function weekLine(open: Pick<Task, "title">[]): string | null {
  if (!open.length) return null;
  if (open.length === 1) {
    const t = open[0].title;
    return `One small thing this week: ${t.charAt(0).toLowerCase()}${t.slice(1)}.`;
  }
  return `${open.length} small things this week. No rush.`;
}

/** The evening frost warning's line ("Down to −2°. 2 things before dark."). */
export function frostWarningBody(notice: Pick<Notice, "low" | "checklist">, units: "C" | "F" | undefined): string {
  const left = notice.checklist.filter((c) => !c.done_at).length;
  return `${notice.low !== null ? `Down to ${deg(notice.low, units)}. ` : ""}${left ? `${left} ${left === 1 ? "thing" : "things"} before dark.` : "Everything's done."}`;
}

export interface Note {
  title: string;
  body: string;
  url: string;
}

/**
 * The note woken by the daily push (the app is closed). A push must always show something,
 * so with no jobs it says the field is resting. Frost leads, when frost warnings are on: the
 * forecast's low tonight as read just now (lowTonight), which can call off a frost notice made
 * from an earlier forecast; without one (offline), today's frost notice.
 */
export function closedAppNote(input: { tasks: Task[]; notices: Notice[]; today: string; units: "C" | "F"; frostWarnings: boolean; lowTonight: number | null; weekly?: boolean }): Note {
  // Tonight's jobs as the forecast read now has them (core/weather taskStandsAt): the fleece for a frost
  // called off, or closing a cold frame on a night gone mild, isn't one of today's things. (Such jobs are for
  // their own day only, so tonight's low is the one that applies.)
  const tasks = input.tasks.filter((t) => taskStandsAt(t, input.lowTonight));
  const jobs = input.weekly
    ? (weekLine(openThisWeek(tasks, input.today)) ?? "Nothing to do this week. The field is resting.")
    : (jobsLine(openToday(tasks, input.today)) ?? "Nothing to do today. The field is resting.");
  const notice = input.notices.find((n) => !n.deleted_at && n.kind === "frost" && n.for_date === input.today);
  // A notice the rules made follows the forecast read now; any other (the demo's story) keeps its own low.
  const own = notice && !notice.id.startsWith("weather:") && notice.low !== null ? notice.low : null;
  const low = !input.frostWarnings ? null : (own ?? input.lowTonight ?? notice?.low ?? null);
  if (low !== null && low <= 0) return { title: "Frost tonight", body: `Down to ${deg(low, input.units)}. ${jobs}`, url: notice ? `/notice/${notice.id}` : "/" };
  return input.weekly ? { title: "This week in the field", body: jobs, url: "/week" } : { title: "Today in the field", body: jobs, url: "/" };
}
