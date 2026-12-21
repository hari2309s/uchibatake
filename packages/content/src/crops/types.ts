import type { ClimateType } from "../seasons/types.ts";
import type { Timing } from "./timing.ts";

/** A date range "MM-DD" to "MM-DD", inclusive; may wrap the year end. */
export interface Window {
  from: string;
  to: string;
}

/** When to do what, for one climate type. Empty when we don't know: say less. */
export interface ClimateWindows {
  /** Sow under cover (windowsill, greenhouse, propagator). */
  sowIndoors?: Window[];
  /** Sow or plant straight outside (for garlic: push the cloves in). */
  sow?: Window[];
  /** Move young plants outside, or plant bought plants / crowns / runners. */
  plantOut?: Window[];
  harvest?: Window[];
}

export interface Applies {
  ok: boolean;
  /** Plain words, shown greyed when it doesn't apply ("Not for beans. Try green onions or celery."). */
  why?: string;
}

export interface Problem {
  id: string;
  name: string;
  /** What it looks like, in plain words. */
  signs?: string;
  /** Gentlest first: by hand, then barriers, then (organic, child-safe) products. Empty until checked. */
  fixes: string[];
}

export interface HowToStep {
  heading: string;
  detail?: string;
}

export interface HowTo {
  id: string;
  title: string;
  steps: HowToStep[];
}

/**
 * Japan's growing zones, as Japanese seed packets use them, by the place's mean
 * yearly temperature: colder than 9 °C (Hokkaido), 9–12 °C (cold),
 * 12–15 °C (general, or intermediate) and 15–18 °C (warm). Warmer than 18 °C (Okinawa) has none.
 */
export type JapanZone = "coldest" | "cold" | "general" | "warm";

/** A neighbour: another crop in the catalogue, or a plant we don't carry (by name). */
export type Neighbour = string | { name: string };

/** Where Uchibatake is for: Europe (with the UK), the US and Japan. */
export type Region = "eu" | "us" | "jp";

export interface Source {
  title: string;
  url: string;
}

export interface Crop {
  id: string;
  name: string;
  /** Other names people search for ("corn salad", "spring onions"). */
  aka?: string[];
  kind: "vegetable" | "herb" | "fruit";
  difficulty?: "very-easy" | "easy" | "some-care";
  sun?: "full" | "sun-or-part" | "part";
  /** Between plants, in cm (the middle of the source's range). */
  spacingCm?: number;
  /** Smallest pot that suits it, in cm. */
  pot?: { depthCm?: number; widthCm?: number };
  start: { seed: Applies; plant: Applies; scraps: Applies };
  /** Days from sowing to the first picking, the shortest the source gives. Unset when the source doesn't say. */
  daysToFirstPick?: number;
  /**
   * Days from setting a plant out to the first picking, where the source counts from transplants (Colorado
   * State's tomatoes, peppers, aubergines and cole crops). Used for plants bought or raised elsewhere, and
   * for picking dates after planting out. Unset: worked out from the days from sowing, less the weeks raised.
   */
  daysFromPlanting?: number;
  /** The year after planting that picking starts, when it isn't the first (rhubarb: nothing in year one, so 2). */
  firstPickYear?: number;
  /** The verb for starting it, when "Sow" is wrong ("Plant the cloves of" → "Plant garlic"). */
  sowVerb?: string;
  /** RHS dates for mild maritime places (key "temperate"). */
  windows: Partial<Record<ClimateType, ClimateWindows>>;
  /** Dates from a Japanese seed company's calendar, by zone (crops/japan.ts). Used for places in Japan. */
  japan?: Partial<Record<JapanZone, ClimateWindows>>;
  /** Frost- and temperature-relative timing, for everywhere else (crops/timing.ts). */
  timing?: Timing;
  /** Where families commonly grow it: ranks it first for them. */
  popularIn?: Region[];
  goodWith?: Neighbour[];
  keepApart?: Neighbour[];
  kidTip?: string;
  care?: { water?: string; feed?: string; pick?: string };
  /**
   * The same plants keep giving over weeks of picking, as its picking note (care.pick, from its sources)
   * says in as many words: "Pick often and it keeps going", "Cut and come again", "Outer leaves for
   * months". "Pick often" alone isn't enough. Unset, we don't say "with more coming" (K05).
   */
  keepsCropping?: true;
  /**
   * When there's lots, a family counts it one by one ("About six are ready"): fruiting crops (courgettes,
   * tomatoes…), cobs, and the big napa cabbage and daikon. Unset for leaves, pods, herbs, and heads and
   * roots cut or pulled a few at a time: we don't ask how many, and say only "Ready" (K05).
   */
  countedOneByOne?: true;
  howTo?: HowTo[];
  problems?: Problem[];
  /** Where the facts come from. A crop with no sources carries no growing facts. */
  sources: Source[];
  /** Fields left empty on purpose until there's a source, for the owner to review. */
  unsure?: string[];
}
