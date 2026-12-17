import type { Harvest, JournalEntry, Planting } from "./types.ts";

/**
 * One moment in a plant's story: its start (with the page written that day, if there is one),
 * a journal page about it, or a picking. Each screen words them its own way.
 */
export type StoryMoment =
  | { on: string; kind: "start"; page: JournalEntry | null }
  | { on: string; kind: "page"; page: JournalEntry }
  | { on: string; kind: "harvest"; harvest: Harvest };

/**
 * A plant's story, oldest first: its start, the journal pages that name it (in the order given),
 * and its pickings. A picking on a day a 収 page already tells isn't told twice; a page written the
 * day it started belongs to the start.
 */
export function plantStory(p: Planting, journal: JournalEntry[], harvests: Harvest[]): StoryMoment[] {
  const pages = journal.filter((j) => !j.deleted_at && j.planting_ids.includes(p.id));
  const told = new Set(pages.filter((j) => j.seal === "収").map((j) => j.written_on));
  const startPage = pages.find((j) => j.written_on === p.started_on) ?? null;
  const moments: StoryMoment[] = [
    { on: p.started_on, kind: "start", page: startPage },
    ...pages.filter((j) => j !== startPage).map((page) => ({ on: page.written_on, kind: "page" as const, page })),
    ...harvests.filter((h) => !h.deleted_at && !told.has(h.picked_on)).map((harvest) => ({ on: harvest.picked_on, kind: "harvest" as const, harvest })),
  ];
  return moments.sort((a, b) => a.on.localeCompare(b.on));
}
