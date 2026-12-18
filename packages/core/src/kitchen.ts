import { CROPS, type Place } from "@uchibatake/content";
import { growthStatus } from "./growth.ts";
import { isIndoors } from "./space-words.ts";
import type { ListItem, Planting, Space } from "./types.ts";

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

export interface ListView {
  /** To get from the shop (not in the bag yet). */
  shop: { item: ListItem; soon: FieldMatch | null }[];
  /** On the list, and ready at home this week (K01): moved here unless the family keeps buying it. */
  field: { item: ListItem; match: FieldMatch }[];
  /** Ticked in the shop, until "Done shopping". */
  bag: ListItem[];
}

/**
 * The list as K01 shows it. `move`: Settings › Move field items automatically (K09). With it off,
 * a ready item stays with the shop things and carries its match as a soft line.
 */
export function listView(items: ListItem[], plantings: Planting[], spaces: Space[], today: string, place: Place | null, move = true, picked: ReadonlySet<string> = new Set()): ListView {
  const view: ListView = { shop: [], field: [], bag: [] };
  const open = items.filter(isOpen).sort((a, b) => a.created_at - b.created_at);
  for (const item of open) {
    if (item.bought_at !== null) {
      view.bag.push(item);
      continue;
    }
    const match = fieldFor(item.crop_id, plantings, spaces, today, place, picked);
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
