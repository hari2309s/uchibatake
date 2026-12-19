import { cropById, CROPS, inWindows, windowsFor, type Crop, type Place } from "@uchibatake/content";
import { addDays, daysBetween } from "./dates.ts";
import { lightSuits, rankSpaces, SUN_NEED_WORDS } from "./fit.ts";
import { growthStatus } from "./growth.ts";
import { startsNow } from "./plan.ts";
import { isIndoors, SUN_WORDS } from "./space-words.ts";
import type { Harvest, ListItem, Member, Planting, Space, Task } from "./types.ts";


/*
 * The kitchen list's rules (K01–K03, K06), as plain functions: tidying what's typed or pasted,
 * knowing which catalogue crop an item is, and what the family's field has ready for it. Crops are
 * matched only by the catalogue's own names (`name`, `aka`: English, Dutch and the other names
 * the crop notes give) and their plurals: never guessed.
 */

/** One tidied row: "Tomatoes" with "2 tins". */
export interface Parsed {
  name: string;
  qty: string | null;
}

const UNITS = "tins?|cans?|bags?|bunch(?:es)?|packs?|packets?|bottles?|jars?|boxes|box|kg|g|grams?|l|ml|litres?|liters?|loaf|loaves|heads?|cartons?|pots?|punnets?|dozen";
/** "2 tins of tomatoes", "1.5 kg potatoes", "3 lemons", "2x milk". */
const LEADING = new RegExp(`^(\\d+(?:[.,]\\d+)?)(?:\\s*[x×]\\s*|\\s*((?:${UNITS})\\b)\\s*|\\s+)(?:of\\s+)?(.+)$`, "i");
/** "milk x2", "eggs × 12". */
const TRAILING = /^(.+?)\s*[x×]\s*(\d+)$/i;

/** "PARSLEY" and "parsley" become "Parsley"; "rye bread" becomes "Rye bread"; mixed case is kept ("Albert Cuyp"). */
function tidyCase(s: string): string {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return t;
  const lettersOnly = t.replace(/[^\p{L}]/gu, "");
  const plain = lettersOnly === lettersOnly.toUpperCase() || lettersOnly === lettersOnly.toLowerCase();
  const base = plain ? t.toLowerCase() : t;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** One typed item: a name and its quantity, if it has one. Null when nothing is left. */
export function parseItem(raw: string): Parsed | null {
  const s = raw
    .trim()
    // Bullets and list numbers from a notes app: "- milk", "• eggs", "1. rice", "[ ] bread".
    .replace(/^(?:[-*•·–—]+|\d+[.)](?=\s)|\[\s?[xX]?\s?\])\s*/, "")
    .trim();
  if (!s) return null;
  const lead = LEADING.exec(s);
  if (lead && /\p{L}/u.test(lead[3])) {
    const qty = [lead[1].replace(",", "."), lead[2]?.toLowerCase()].filter(Boolean).join(" ");
    return { name: tidyCase(lead[3]), qty };
  }
  const trail = TRAILING.exec(s);
  if (trail) return { name: tidyCase(trail[1]), qty: trail[2] };
  return { name: tidyCase(s), qty: null };
}

/**
 * A pasted or typed list, tidied (K02): split on new lines and commas, bullets and blank lines
 * dropped, case tidied, a bare number after a comma kept as the item's quantity ("Oat milk, 2"),
 * and repeats folded into one.
 */
export function parseList(text: string): Parsed[] {
  const out: Parsed[] = [];
  for (const line of text.split(/\r?\n/)) {
    // A comma between two digits is a decimal comma ("1,5 kg"), not a new item.
    for (const part of line.split(/;|,(?!\d)|(?<!\d),/)) {
      const bare = part.trim();
      if (/^\d+(?:[.,]\d+)?$/.test(bare) && out.length && !out[out.length - 1].qty) {
        out[out.length - 1].qty = bare.replace(",", ".");
        continue;
      }
      const p = parseItem(part);
      if (p && !out.some((o) => sameItem(o.name, p.name))) out.push(p);
    }
  }
  return out;
}

/**
 * A recipe's shop line as a list row (K06): "Floury potatoes, 1.5 kg" is potatoes with 1.5 kg;
 * "Mustard, salt, pepper" stays one row, as the recipe wrote it.
 */
export function fromRecipeLine(line: string): Parsed {
  const m = /^(.+?),\s*(\d.*)$/.exec(line.trim());
  return m ? { name: tidyCase(m[1]), qty: m[2].trim() } : { name: tidyCase(line), qty: null };
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The ways a word is written in one and many: "tomatoes" → tomato, "berries" → berry, "leeks" → leek. */
function forms(s: string): string[] {
  const f = fold(s);
  if (!f) return [];
  const out = new Set([f]);
  if (f.endsWith("ies")) out.add(`${f.slice(0, -3)}y`);
  if (f.endsWith("oes") || f.endsWith("ches") || f.endsWith("shes")) out.add(f.slice(0, -2));
  if (f.endsWith("s") && !f.endsWith("ss")) out.add(f.slice(0, -1));
  return [...out];
}

/** The same thing on a list, however it's written ("Leek" and "leeks"). */
export function sameItem(a: string, b: string): boolean {
  const fb = forms(b);
  return forms(a).some((x) => fb.includes(x));
}

let index: Map<string, string> | null = null;
/** Every catalogue name and other name, in its folded forms → crop id. Built once. */
function names(): Map<string, string> {
  if (index) return index;
  index = new Map();
  for (const c of CROPS) {
    for (const n of [c.name, ...(c.aka ?? [])]) for (const f of forms(n)) if (!index.has(f)) index.set(f, c.id);
  }
  return index;
}

/** The catalogue crop a list item is, by the crop notes' own names only; null when none says so. */
export function matchCrop(name: string): string | null {
  const idx = names();
  for (const f of forms(name)) {
    const id = idx.get(f);
    if (id) return id;
  }
  return null;
}

/** "In the shop" order and the list's groups. */
export const isOpen = (i: ListItem) => i.kind === "item" && !i.deleted_at && !i.cleared_at;
export const inBag = (i: ListItem) => isOpen(i) && i.bought_at !== null;

/** A growing planting of the crop, where it grows, and when it's ready. */
export interface FieldMatch {
  planting: Planting;
  space: Space | null;
  /** 0 = ready now. */
  readyInDays: number;
}

/** Within this many days, an item shows "nearly ready" (K01). */
export const SOON_DAYS = 10;

/**
 * The family's soonest planting of a crop that is ready, or nearly (null: none we can vouch for).
 * Ready is what the crop data says, or a plant in its picking season that the family has already
 * picked from (`picked`: plantings with a harvest logged): their own log is the evidence.
 */
export function fieldFor(cropId: string | null, plantings: Planting[], spaces: Space[], today: string, place: Place | null, picked: ReadonlySet<string> = new Set()): FieldMatch | null {
  if (!cropId) return null;
  let best: FieldMatch | null = null;
  for (const p of plantings) {
    if (p.crop_id !== cropId || p.status !== "growing" || p.deleted_at) continue;
    const space = spaces.find((s) => s.id === p.space_id) ?? null;
    const g = growthStatus(p, today, { indoors: isIndoors(space), place });
    const days = g.readyInDays ?? (g.inSeason && picked.has(p.id) ? 0 : null);
    if (days === null || days > SOON_DAYS) continue;
    if (!best || days < best.readyInDays) best = { planting: p, space, readyInDays: days };
  }
  return best;
}

/**
 * A crop the family has lots of (K05): a growing planting of it, ready now on their word. Its space
 * only when every planting of it is in that one space (otherwise none: "at home").
 */
export function plentyMatch(cropId: string, plantings: Planting[], spaces: Space[]): FieldMatch | null {
  const growing = plantings.filter((x) => x.crop_id === cropId && x.status === "growing" && !x.deleted_at);
  if (!growing.length) return null;
  const one = growing.every((x) => x.space_id === growing[0].space_id);
  return { planting: growing[0], space: one ? (spaces.find((s) => s.id === growing[0].space_id) ?? null) : null, readyInDays: 0 };
}

/** K05: how long "with more coming" must hold, in days. */
const MORE_AHEAD = 14;

/**
 * K05 "with more coming": the crop keeps cropping when picked (its sources say so: Crop.keepsCropping),
 * and its picking season still runs two weeks from now where it grows. Indoors (every planting of it
 * on a windowsill or rack) the outdoor dates don't hold, so only an all-year season counts, as in
 * growthStatus. Unknown: false, and nothing is said.
 */
export function moreComing(cropId: string, plantings: Planting[], spaces: Space[], today: string, place: Place | null): boolean {
  const crop = cropById(cropId);
  if (!crop?.keepsCropping || !crop.sources.length) return false;
  // Regrown from scraps: on its own clock, with no picking season (growthStatus).
  const growing = plantings.filter((p) => p.crop_id === cropId && p.status === "growing" && !p.deleted_at && p.start_method !== "scraps");
  if (!growing.length) return false;
  const harvest = windowsFor(crop, place)?.harvest;
  if (!harvest?.length) return false;
  const indoors = growing.every((p) => isIndoors(spaces.find((s) => s.id === p.space_id)));
  if (indoors && !harvest.some((w) => w.from === "01-01" && w.to === "12-31")) return false;
  // Every day of the next two weeks, so a gap between two picking windows isn't stepped over.
  for (let d = 0; d <= MORE_AHEAD; d++) if (!inWindows(addDays(today, d).slice(5), harvest)) return false;
  return true;
}

/**
 * K05: crops a family picks and counts one by one ("About six are ready"). Leaves, pods, herbs and
 * roots pulled a few at a time aren't counted: we don't ask, and say only "Ready".
 */
export const COUNTED_CROPS: ReadonlySet<string> = new Set(["courgette", "cucumbers", "aubergines", "peppers", "pumpkins", "sweetcorn", "tomatoes", "napa-cabbage", "daikon"]);

const countOf = (qty: string | null) => (qty && /^\d{1,3}$/.test(qty) && Number(qty) > 0 ? Number(qty) : null);

/**
 * K05: the family's "about how many are ready" for a crop this week: the newest count on any of this
 * week's marks for it (two phones may each have made one, and said it on either). Null: not said.
 */
export function plentyCount(items: ListItem[], cropId: string, today: string): number | null {
  const said = items.filter((i) => i.crop_id === cropId && isPlentyNow(i, today) && countOf(i.qty) !== null);
  said.sort((a, b) => b.updated_at - a.updated_at);
  return said.length ? countOf(said[0].qty) : null;
}

export interface ListView {
  /** To get from the shop (not in the bag yet). */
  shop: { item: ListItem; soon: FieldMatch | null }[];
  /** On the list, and ready at home this week (K01): moved here unless the family keeps buying it. */
  field: { item: ListItem; match: FieldMatch }[];
  /** Ticked in the shop, until "Done shopping". */
  bag: ListItem[];
}

/** K05: a plenty mark that counts this week (made in the last seven days, not taken back). */
export const isPlentyNow = (i: ListItem, today: string) => i.kind === "plenty" && !!i.crop_id && !i.deleted_at && !i.cleared_at && i.added_on >= addDays(today, -6) && i.added_on <= today;

/**
 * K05: the crops a family has said they have lots of this week ("Lots of these"): the newest mark
 * per crop, for seven days from the day it was made, until someone takes it back.
 */
export function plentyNow(items: ListItem[], today: string): ListItem[] {
  const byCrop = new Map<string, ListItem>();
  for (const i of items) {
    if (!isPlentyNow(i, today)) continue;
    const had = byCrop.get(i.crop_id!);
    if (!had || had.created_at < i.created_at) byCrop.set(i.crop_id!, i);
  }
  return [...byCrop.values()].sort((a, b) => a.created_at - b.created_at);
}

/** K05 from the harvest log: weeks of picking looked back over, the fewest that make a "usual", and how far over it counts. */
const LOTS_WEEKS = 8;
const LOTS_MIN_WEEKS = 3;
const LOTS_TIMES = 2;
/** And at least this much more than usual, so a tiny usual never makes "lots" of a few. */
const LOTS_MORE_BY: Record<Harvest["unit"], number> = { count: 4, g: 500 };

export interface PickedLots {
  cropId: string;
  unit: Harvest["unit"];
  /** What they picked in the last seven days, and in a usual week of picking it (the median). */
  week: number;
  usual: number;
}

/**
 * K05, from the harvest log: a crop picked this week at least twice as much as in a usual week of
 * picking it, so the list can ask "Lots of these?" (never marks it: a plenty mark is the family's
 * word). Only in the unit they pick it in; "usual" is the median of the weeks they picked it in the
 * eight before, and needs three of them. Not for a crop marked this week (or marked and taken back:
 * "Not so many now" is their answer too), or not growing now. The most over its usual first.
 */
export function pickedLots(harvests: Harvest[], plantings: Planting[], items: ListItem[], today: string): PickedLots[] {
  const since = addDays(today, -6);
  const answered = new Set(items.filter((i) => i.kind === "plenty" && !i.deleted_at && i.added_on >= since && i.added_on <= today).map((i) => i.crop_id));
  const live = plantings.filter((p) => !p.deleted_at);
  const growing = new Set(live.filter((p) => p.status === "growing").map((p) => p.crop_id));
  // A deleted planting's pickings don't count (added by mistake, most likely).
  const cropOf = new Map(live.map((p) => [p.id, p.crop_id]));
  const oldest = addDays(today, -7 * (LOTS_WEEKS + 1) + 1);
  // Totals by crop, unit and week back (0 = the last seven days).
  const totals = new Map<string, Map<number, number>>();
  for (const h of harvests) {
    if (h.deleted_at || h.picked_on > today || h.picked_on < oldest || !(h.amount > 0)) continue;
    // Picked from a planting (every picking logged from one names its crop too): only while that planting stands.
    if (h.planting_id && !cropOf.has(h.planting_id)) continue;
    const cropId = (h.planting_id ? cropOf.get(h.planting_id) : null) ?? h.crop_id;
    if (!cropId || answered.has(cropId) || !growing.has(cropId)) continue;
    const back = Math.floor(daysBetween(h.picked_on, today) / 7);
    const key = `${cropId}|${h.unit}`;
    const weeks = totals.get(key) ?? new Map<number, number>();
    weeks.set(back, (weeks.get(back) ?? 0) + h.amount);
    totals.set(key, weeks);
  }
  const lots: PickedLots[] = [];
  for (const [key, weeks] of totals) {
    const week = weeks.get(0);
    const before = [...weeks].filter(([back]) => back > 0).map(([, total]) => total).sort((a, b) => a - b);
    if (!week || before.length < LOTS_MIN_WEEKS) continue;
    const mid = before.length >> 1;
    const usual = before.length % 2 ? before[mid] : (before[mid - 1] + before[mid]) / 2;
    // Twice the usual, and a real heap more: not two tomatoes against one.
    if (week < usual * LOTS_TIMES || week - usual < LOTS_MORE_BY[key.endsWith("|g") ? "g" : "count"]) continue;
    const [cropId, unit] = key.split("|") as [string, Harvest["unit"]];
    lots.push({ cropId, unit, week, usual });
  }
  return lots.sort((a, b) => b.week / b.usual - a.week / a.usual || a.cropId.localeCompare(b.cropId));
}

/**
 * The list as K01 shows it. `move`: Settings › Move field items automatically (K09). With it off,
 * a ready item stays with the shop things and carries its match as a soft line. A crop the family
 * has lots of this week (K05, plentyNow) is ready on their word, wherever it's growing.
 */
export function listView(items: ListItem[], plantings: Planting[], spaces: Space[], today: string, place: Place | null, move = true, picked: ReadonlySet<string> = new Set()): ListView {
  const plenty = new Set(plentyNow(items, today).map((i) => i.crop_id));
  const view: ListView = { shop: [], field: [], bag: [] };
  const open = items.filter(isOpen).sort((a, b) => a.created_at - b.created_at);
  for (const item of open) {
    if (item.bought_at !== null) {
      view.bag.push(item);
      continue;
    }
    const match = (plenty.has(item.crop_id) ? plentyMatch(item.crop_id!, plantings, spaces) : null) ?? fieldFor(item.crop_id, plantings, spaces, today, place, picked);
    const keepBuying = item.buy_until !== null && item.buy_until >= today;
    if (match && match.readyInDays === 0 && move && !keepBuying) view.field.push({ item, match });
    else view.shop.push({ item, soon: match && !keepBuying ? match : null });
  }
  view.bag.sort((a, b) => (a.bought_at ?? 0) - (b.bought_at ?? 0));
  return view;
}

/** What a paste would add, and which of it the open list already has (K02: "Rice is already on the list"). */
export function newRows(parsed: Parsed[], items: ListItem[]): { add: Parsed[]; already: string[] } {
  const open = items.filter(isOpen);
  const add: Parsed[] = [];
  const already: string[] = [];
  for (const p of parsed) {
    if (open.some((i) => sameItem(i.name, p.name))) already.push(p.name);
    else add.push(p);
  }
  return { add, already };
}

// ── What the list asked (K04, K05), shared by the family ─────────────────────

const isAsked = (i: ListItem) => i.kind === "asked" && !i.deleted_at && !!i.crop_id;

/** K05: the family said "Not this week" to "Lots of these?" for this crop in the last 7 days (on any phone). */
export const lotsSnoozed = (items: ListItem[], cropId: string, today: string): boolean =>
  items.some((i) => isAsked(i) && i.qty === "lots" && i.crop_id === cropId && i.added_on <= today && addDays(i.added_on, 7) > today);

/** K04: the last growing card a family phone showed: which crop, the day it first showed, and whether it was answered. */
export interface CardSeen {
  crop: string;
  on: string;
  done: boolean;
}

export function cardSeen(items: ListItem[]): CardSeen | null {
  // By day; on one day, the same crop answered beats shown (two phones' clocks never decide that), then the later stamp.
  const answered = (i: ListItem, j: ListItem) => (i.crop_id === j.crop_id ? Number(i.qty === "grow-done") - Number(j.qty === "grow-done") : 0);
  const last = items.filter((i) => isAsked(i) && (i.qty === "grow" || i.qty === "grow-done")).sort((a, b) => a.added_on.localeCompare(b.added_on) || answered(a, b) || a.updated_at - b.updated_at).at(-1);
  return last ? { crop: last.crop_id!, on: last.added_on, done: last.qty === "grow-done" } : null;
}

// ── K04 Something you could grow ─────────────────────────────────────────────

/** The family's kitchen list and field, for a growing suggestion. */
export interface GrowCard {
  cropId: string;
  /** Times it went on the list in the last 120 days, and the first of those days. */
  count: number;
  since: string;
  /** The family's space that suits it best. */
  space: Space;
  /** How it would start there: now, or from `from` (the first day it can, within six months). */
  how: NonNullable<ReturnType<typeof startsNow>>;
  now: boolean;
  from: string | null;
}

const LOOK_BACK_DAYS = 120;
const TIMES = 3;
const AHEAD_DAYS = 183;

/**
 * K04: at most one crop worth growing, from what the family keeps buying. Every check must pass:
 * added at least 3 times in 120 days; a catalogue crop with sources; not growing already, nor
 * marked "not for us"; a space of theirs it fits (core/fit.ts); and their place known, so its
 * season is. It can start now, or its season opens within six months (`from`). Otherwise: null.
 */
export function growCard(items: ListItem[], plantings: Planting[], spaces: Space[], today: string, place: Place | null): GrowCard | null {
  if (!place) return null;
  const since = addDays(today, -LOOK_BACK_DAYS);
  const notForUs = new Set(items.filter((i) => i.kind === "not-for-us" && !i.deleted_at).map((i) => i.crop_id));
  const growing = new Set(plantings.filter((p) => p.status === "growing" && !p.deleted_at).map((p) => p.crop_id));
  const counts = new Map<string, { count: number; since: string }>();
  for (const i of items) {
    if (i.kind !== "item" || i.deleted_at || !i.crop_id || i.added_on < since) continue;
    const c = counts.get(i.crop_id) ?? { count: 0, since: i.added_on };
    counts.set(i.crop_id, { count: c.count + 1, since: i.added_on < c.since ? i.added_on : c.since });
  }
  const candidates = [...counts].filter(([id, c]) => c.count >= TIMES && !notForUs.has(id) && !growing.has(id)).sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));
  const plantSpaces = spaces.filter((s) => s.type !== "water" && !s.deleted_at);
  for (const [cropId, c] of candidates) {
    const crop = cropById(cropId);
    if (!crop?.sources.length) continue;
    // Its light too (K04: "fits its light"): never a space the family said is too dark for it, and
    // one they said suits it before one whose light we don't know.
    const light = (s: Space) => lightSuits(crop, s);
    const said = (s: Space) => Number(light(s) === true);
    const fits = rankSpaces(crop, plantSpaces, today.slice(5), place)
      .filter((f) => f.score > 0 && light(f.space) !== false)
      .sort((a, b) => b.score - a.score || said(b.space) - said(a.space));
    // Not now: a space they said suits it, then the soonest start.
    let best: GrowCard | null = null;
    for (const { space } of fits) {
      const asPlan = { key: space.id, type: space.type, name: space.name };
      const nowHow = startsNow(crop, asPlan, today.slice(5), place);
      if (nowHow) return { cropId, count: c.count, since: c.since, space, how: nowHow, now: true, from: null };
      // When it next can, within six months.
      for (let d = 1; d <= AHEAD_DAYS; d++) {
        const day = addDays(today, d);
        const how = startsNow(crop, asPlan, day.slice(5), place);
        if (how) {
          const better = !best || said(space) > said(best.space) || (said(space) === said(best.space) && day < best.from!);
          if (better) best = { cropId, count: c.count, since: c.since, space, how, now: false, from: day };
          break;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * K04: where it grows well, in a line or two, only from what's known: the crop's sun need and
 * smallest pot (its sources), and the sun the family said that spot gets. Unknown: nothing said.
 * "Sun or part sun suits chives, and that spot gets part sun. A pot 20 cm deep is big enough."
 * A rack with a grow light: nothing about the window's sun (lightSuits).
 */
export function growsWell(crop: Pick<Crop, "name" | "sun" | "pot">, space: Pick<Space, "type" | "sun" | "containers" | "rack">): string | null {
  const lines: string[] = [];
  if (lightSuits(crop, space) && crop.sun && space.sun) lines.push(`${SUN_NEED_WORDS[crop.sun]} suits ${crop.name.toLowerCase()}, and that spot gets ${SUN_WORDS[space.sun].toLowerCase()}.`);
  const inPots = space.type === "balcony" || space.type === "windowsill" || (space.containers ?? []).includes("pots") || space.rack?.medium === "soil";
  const cm = crop.pot?.depthCm ?? crop.pot?.widthCm;
  if (inPots && cm && space.rack?.medium !== "water") lines.push(`A pot ${cm} cm ${crop.pot?.depthCm ? "deep" : "wide"} is big enough.`);
  return lines.length ? lines.join(" ") : null;
}

/** K10: the most a picking job counts (a child counts them drawn); more, and it says "some". */
export const PICK_MAX = 10;

/** K10: a list item's quantity as a count to pick ("5" → 5), or null ("2 tins", "12", none). */
export function countToPick(qty: string | null): number | null {
  const q = qty?.trim() ?? "";
  const n = /^\d{1,2}$/.test(q) ? Number(q) : 0;
  return n >= 1 && n <= PICK_MAX ? n : null;
}

/** K10: how many to pick, from a picking job's title ("Pick 5 chives" → 5; web lib/data/list.ts giveToChild writes it). */
export function pickCount(title: string): number | null {
  return countToPick(/^Pick (\d{1,2}) /.exec(title)?.[1] ?? null);
}

/**
 * K10: a child's picking job made from the kitchen list ("Pick 5 chives", "Pick some kale"): how many
 * (null: "some") and which catalogue crop, from its own title, so it reads the same if the planting
 * goes. A job someone typed ("Pick 3 snails off the lettuce") names no crop, so it isn't one.
 */
export function pickJob(t: Pick<Task, "title" | "source" | "planting_ids">): { count: number | null; cropId: string } | null {
  if (t.source !== "user" || t.planting_ids.length !== 1) return null;
  const m = /^Pick (\d{1,2}|some) (.+)$/.exec(t.title);
  const cropId = m ? matchCrop(m[2]) : null;
  return m && cropId ? { count: m[1] === "some" ? null : countToPick(m[1]), cropId } : null;
}

/**
 * K10: a child under five, by the age the family gave ("Noor's view would show the drawing only"):
 * their picking jobs are the drawing alone. No age given: we don't guess, and the words stay.
 */
export const tooYoungToRead = (m: Pick<Member, "kind" | "age">) => m.kind === "child" && m.age !== null && m.age < 5;

/**
 * K10: the second job that goes with a picking job, "Carry the colander to Ida": its id is the picking
 * job's own, plus ":carry", so the two stay together on every phone without anything else to keep.
 */
export const carryJobId = (pickId: string) => `${pickId}:carry`;
/** The picking job a carry job goes with, or null when it isn't one. */
export const pickJobIdOf = (carryId: string) => (carryId.endsWith(":carry") ? carryId.slice(0, -":carry".length) : null);
