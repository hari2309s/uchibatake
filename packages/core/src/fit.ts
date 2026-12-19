import { inWindows, windowsFor, type Place, type Crop } from "@uchibatake/content";
import type { Facing, Space } from "./types.ts";
import { startsNow } from "./plan.ts";
import { FACING_WORDS, SUN_WORDS } from "./space-words.ts";

/*
 * How well a crop fits a space, in plain words, from the crop data only:
 * indoors or out, whether the sources say it suits a container (and how
 * deep), whether it can start there now, and the spot's light (lightSuits).
 */

export interface Fit {
  space: Space;
  /** 2 = good, 1 = possible, 0 = not here. */
  score: 0 | 1 | 2;
  reason: string;
}

const INDOOR = (s: Space) => s.type === "windowsill" || s.type === "rack";

export function fitFor(crop: Crop, space: Space, md: string, place: Place | null): Fit {
  const fit = placeFit(crop, space, md, place);
  // A spot the family said is too dark for it: possible at best, and the reason says why (in K04's words),
  // with the pot it needs, if any.
  if (fit.score > 0 && tooDark(crop, space) && crop.sun && space.sun) {
    const light = `${SUN_NEED_WORDS[crop.sun]} suits ${crop.name.toLowerCase()}, and that spot gets ${SUN_WORDS[space.sun].toLowerCase()}.`;
    return { space, score: 1, reason: space.type === "balcony" ? `${light} ${fit.reason}` : light };
  }
  return fit;
}

/** A spot the family said gets too little sun for this crop (lightSuits). */
export const tooDark = (crop: Pick<Crop, "sun">, space: Pick<Space, "sun"> & { rack?: Space["rack"] }): boolean => lightSuits(crop, space) === false;

function placeFit(crop: Crop, space: Space, md: string, place: Place | null): Fit {
  const name = crop.name.toLowerCase();
  const asPlanSpace = { key: space.id, type: space.type, name: space.name };
  const now = place ? startsNow(crop, asPlanSpace, md, place) : null;
  const facing = space.facing ? FACING_WORDS[space.facing] : null;

  if (INDOOR(space)) {
    const small = crop.kind === "herb" || crop.id === "pea-shoots" || crop.start.scraps.ok;
    if (!small) return { space, score: 0, reason: `Too small for ${name}.` };
    return { space, score: now ? 2 : 1, reason: now ? "Indoors and warm. A good spot for it." : "Indoors. Fine for it, in its season." };
  }
  if (space.type === "balcony") {
    if (!crop.pot) return { space, score: 0, reason: `We don't know that ${name} suits a pot.` };
    const deep = crop.pot.depthCm ?? crop.pot.widthCm;
    return { space, score: now ? 2 : 1, reason: `Works in a pot${deep ? ` at least ${deep} cm ${crop.pot.depthCm ? "deep" : "wide"}` : ""}.` };
  }
  if (space.type === "greenhouse") return { space, score: now ? 2 : 1, reason: "Covered and sheltered. A few degrees warmer than outside." };
  // Open ground.
  return { space, score: now ? 2 : 1, reason: [space.ground?.split(" · ")[0] ?? "Open ground", facing?.toLowerCase()].filter(Boolean).join(", ") + (now ? ". Good for it now." : ".") };
}

/**
 * Whether a space's light suits a crop: the crop's sun need (from its sources) against the sun the
 * family said the space gets (as Add a space › "Good for" reads them). Full sun suits a crop that
 * wants sun; part sun, one that doesn't need full sun; shade, none ("Most food plants want more sun
 * than this"). Null: either isn't known, or a part-sun crop in full sun, which its sources don't settle,
 * or a rack with a grow light (or one coming), whose plants don't live by the window's sun.
 */
export function lightSuits(crop: Pick<Crop, "sun">, space: Pick<Space, "sun"> & { rack?: Space["rack"] }): boolean | null {
  if (!crop.sun || !space.sun) return null;
  if (space.rack && space.rack.light !== "no") return null;
  if (space.sun === "shade") return false;
  if (space.sun === "part") return crop.sun !== "full";
  return crop.sun === "part" ? null : true;
}

/**
 * Spaces ranked for a crop: best first, the ones that don't suit last (shown greyed, with the reason).
 * Alike otherwise, one whose light the family said suits it (or a rack with a grow light) first, then
 * one whose light isn't known, then one they said is too dark.
 */
export function rankSpaces(crop: Crop, spaces: Space[], md: string, place: Place | null): Fit[] {
  const light = (s: Space) => (s.rack && s.rack.light !== "no" ? 2 : { true: 2, null: 1, false: 0 }[String(lightSuits(crop, s)) as "true" | "null" | "false"]);
  return spaces.map((s) => fitFor(crop, s, md, place)).sort((a, b) => b.score - a.score || light(b.space) - light(a.space) || a.space.sort - b.space.sort);
}

/** Is this crop's starting season open now (anywhere)? */
export function seasonOpen(crop: Crop, md: string, place: Place | null): boolean {
  const w = windowsFor(crop, place);
  return !!w && [w.sow, w.sowIndoors, w.plantOut].some((ws) => inWindows(md, ws));
}

// ── Everyday words (02b–02d, 04) ─────────────────────────────────────────────

/** What light a facing gets (northern hemisphere; flipped south of the equator). */
export function facingLight(f: Facing, south = false): string {
  const flip: Record<Facing, Facing> = { N: "S", NE: "SE", E: "E", SE: "NE", S: "N", SW: "NW", W: "W", NW: "SW" };
  const g = south ? flip[f] : f;
  return { N: "Little direct sun", NE: "Early morning sun", E: "Morning sun", SE: "Morning and midday sun", S: "Sun most of the day", SW: "Afternoon and evening sun", W: "Afternoon and evening sun", NW: "Evening sun in summer" }[g];
}

/** Spacing in everyday terms, with the number: "A hand apart · 15 cm". */
export function spacingWords(cm: number): string {
  const w = cm <= 8 ? "Two fingers apart" : cm <= 20 ? "A hand apart" : cm <= 35 ? "A ruler apart" : cm <= 60 ? "An arm's length apart" : "A big stride apart";
  return `${w} · ${cm} cm`;
}

/** Pot depth in everyday terms: "A bucket deep · 25 cm". */
export function potWords(pot: NonNullable<Crop["pot"]>): string {
  const cm = pot.depthCm ?? pot.widthCm ?? 0;
  const w = cm <= 20 ? "A small pot" : cm <= 30 ? "A bucket deep" : cm <= 45 ? "A big tub" : "A barrel";
  return `${w} · ${cm} cm${pot.depthCm ? "" : " wide"}`;
}

export const DIFFICULTY_WORDS = { "very-easy": "Very easy", easy: "Easy", "some-care": "Needs some care" } as const;
export const SUN_NEED_WORDS = { full: "Full sun", "sun-or-part": "Sun or part sun", part: "Part sun" } as const;
