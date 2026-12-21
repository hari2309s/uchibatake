import type { ClimateWindows, Crop, JapanZone, Source, Window } from "./types.ts";

/*
 * Dates for places in Japan, from Sakata Seed's growing lessons (Sakata no Tane,
 * Engei Tsūshin growing lessons), read December 2026. Most come from the
 * lesson's calendar chart (saibaireki), read by eye to the third of a month:
 * jōjun = 1st–10th, chūjun = 11th–20th, gejun = 21st to the month's end. Where the
 * lesson gives dates in words for the warm-temperate zone (ondanchi) only, they
 * are used for "general" and "warm" and the cold zone is left empty.
 *
 * Zones, by the place's mean yearly temperature (Tohoku Seed, on the regions on seed
 * packets, after the agriculture ministry's research grouping; Sakata's glossary gives
 * kanreichi as 9–12 °C): coldest < 9 °C, cold 9–12 °C, general 12–15 °C,
 * warm 15–18 °C. A chart that merges the general and warm zones gives both the same dates.
 * The coldest zone (Hokkaido) has its own row on a few charts; otherwise it
 * uses the cold zone's dates.
 *
 * "sowIndoors" is Sakata's ikubyō (raised in pots or trays), "plantOut" its teishoku.
 *
 * Difficulty is Sakata's 1–5 star difficulty rating: 1 star = very easy,
 * 2 = easy, 3 or more = some care. Spacing and pot sizes are Sakata's too.
 * These fill fields the RHS left empty; they never replace an RHS figure.
 */

const w = (from: string, to: string): Window => ({ from, to });
const sakata = (n: number, what: string): Source => ({ title: `Sakata Seed: how to grow ${what} (Japanese)`, url: `https://sakata-tsushin.com/lesson-vegetable/detail_${n}/` });
const ZONES_SOURCE: Source = { title: "Tohoku Seed: the regions on seed packets (Japanese)", url: "https://tohokuseed.co.jp/lecture/saibairei.html" };

type Fill = Pick<Crop, "difficulty" | "spacingCm" | "pot" | "daysToFirstPick">;
interface JapanExtra extends Partial<Fill> {
  japan?: Partial<Record<JapanZone, ClimateWindows>>;
  /** What the Japanese dates don't cover, for the owner to review. */
  note?: string;
  sources: Source[];
}

/** One set of dates for both milder zones (a chart that merges them, or words for the warm-temperate zone). */
const mild = (c: ClimateWindows) => ({ general: c, warm: c });

const JAPAN: Record<string, JapanExtra> = {
  tomatoes: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("03-21", "05-21")], plantOut: [w("05-21", "07-15")], harvest: [w("07-01", "10-10")] },
      general: { sowIndoors: [w("03-01", "05-15")], plantOut: [w("05-01", "07-01")], harvest: [w("06-21", "10-15")] },
      warm: { sowIndoors: [w("02-15", "04-25")], plantOut: [w("04-15", "06-30")], harvest: [w("06-01", "11-01")] },
    },
    sources: [sakata(1, "tomatoes")],
  },
  cucumbers: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("05-01", "07-05")], plantOut: [w("06-01", "07-21")], harvest: [w("07-01", "09-30")] },
      general: { sowIndoors: [w("04-15", "05-25")], plantOut: [w("05-15", "06-15")], harvest: [w("06-01", "10-15")] },
      warm: { sowIndoors: [w("04-01", "07-25")], plantOut: [w("04-25", "08-15")], harvest: [w("05-21", "11-15")] },
    },
    sources: [sakata(31, "cucumbers")],
  },
  aubergines: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("03-01", "03-25")], plantOut: [w("05-21", "06-10")], harvest: [w("07-01", "09-30")] },
      general: { sowIndoors: [w("02-01", "03-01")], plantOut: [w("05-01", "05-10")], harvest: [w("06-11", "10-20")] },
      warm: { sowIndoors: [w("02-01", "02-21")], plantOut: [w("04-01", "05-01")], harvest: [w("06-11", "11-10")] },
    },
    sources: [sakata(2, "aubergines")],
  },
  peppers: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("03-11", "04-10")], plantOut: [w("05-21", "06-15")], harvest: [w("07-01", "10-31")] },
      general: { sowIndoors: [w("03-01", "04-05")], plantOut: [w("05-11", "06-10")], harvest: [w("06-11", "10-31")] },
      warm: { sowIndoors: [w("02-21", "03-10")], plantOut: [w("04-21", "05-15")], harvest: [w("06-01", "11-20")] },
    },
    note: "Dates are Sakata's for sweet peppers (piman); chillies are close.",
    sources: [sakata(13, "sweet peppers")],
  },
  courgette: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("04-11", "06-01")], plantOut: [w("05-21", "07-01")], harvest: [w("07-01", "09-25")] },
      general: { sowIndoors: [w("03-11", "05-01")], sow: [w("04-21", "05-25")], plantOut: [w("04-11", "05-25")], harvest: [w("06-01", "08-15")] },
      warm: { sowIndoors: [w("02-11", "04-15")], sow: [w("04-11", "05-15")], plantOut: [w("03-11", "04-30")], harvest: [w("05-01", "08-10")] },
    },
    sources: [sakata(34, "courgettes")],
  },
  pumpkins: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("04-11", "06-10")], plantOut: [w("05-21", "07-05")], harvest: [w("07-21", "10-15")] },
      general: { sowIndoors: [w("03-21", "05-15")], plantOut: [w("05-01", "06-10")], harvest: [w("06-21", "09-15")] },
      warm: { sowIndoors: [w("03-01", "04-25")], plantOut: [w("04-01", "05-15")], harvest: [w("06-11", "09-10")] },
    },
    sources: [sakata(33, "pumpkins")],
  },
  "french-beans": {
    difficulty: "easy",
    japan: {
      cold: { sow: [w("05-11", "05-31")], harvest: [w("08-01", "09-05")] },
      general: { sow: [w("04-11", "06-10")], harvest: [w("06-11", "08-15")] },
      warm: { sow: [w("04-11", "05-25")], harvest: [w("05-21", "08-10")] },
    },
    note: "Dates are Sakata's for bush beans.",
    sources: [sakata(5, "green beans")],
  },
  carrots: {
    difficulty: "some-care",
    japan: {
      cold: { sow: [w("04-01", "07-15")], harvest: [w("07-01", "12-31")] },
      general: { sow: [w("03-11", "04-25"), w("06-11", "08-15")], harvest: [w("06-11", "03-31")] },
      warm: { sow: [w("02-11", "03-31"), w("08-01", "09-15")], harvest: [w("05-11", "07-15"), w("11-11", "03-10")] },
    },
    sources: [sakata(27, "carrots")],
  },
  "pak-choi": {
    difficulty: "very-easy",
    japan: {
      cold: { sow: [w("05-11", "09-05")], harvest: [w("07-11", "11-05")] },
      ...mild({ sow: [w("03-01", "10-10")], harvest: [w("05-11", "12-05")] }),
    },
    note: "Dates are Sakata's for chingensai (green-stemmed pak choi). In March and November Sakata sows under a tunnel.",
    sources: [sakata(20, "pak choi")],
  },
  "napa-cabbage": {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("07-01", "08-10")], harvest: [w("09-11", "12-15")] },
      general: { sowIndoors: [w("08-01", "08-31")], harvest: [w("10-11", "12-31")] },
      warm: { sowIndoors: [w("08-11", "09-10")], harvest: [w("10-01", "02-28")] },
    },
    note: "Only Sakata's late-summer sowing: its spring sowing needs a heated propagator.",
    sources: [sakata(15, "napa cabbage")],
  },
  spinach: {
    difficulty: "easy",
    japan: {
      cold: { sow: [w("04-01", "10-20")], harvest: [w("05-01", "12-31")] },
      general: { sow: [w("03-11", "05-25"), w("07-11", "11-15")], harvest: [w("04-11", "07-20"), w("08-11", "02-05")] },
      warm: { sow: [w("01-11", "04-20"), w("08-01", "09-30")], harvest: [w("09-01", "06-30")] },
    },
    sources: [sakata(16, "spinach")],
  },
  mizuna: {
    difficulty: "very-easy",
    spacingCm: 5,
    japan: {
      cold: { sow: [w("04-11", "09-10")], harvest: [w("06-01", "12-10")] },
      general: { sow: [w("03-11", "10-15")], harvest: [w("05-01", "03-15")] },
      warm: { sow: [w("03-11", "11-01")], harvest: [w("05-01", "03-31")] },
    },
    sources: [sakata(19, "mizuna")],
  },
  komatsuna: {
    difficulty: "very-easy",
    spacingCm: 6,
    daysToFirstPick: 30,
    japan: {
      cold: { sow: [w("04-01", "09-10")], harvest: [w("05-01", "10-31")] },
      ...mild({ sow: [w("03-01", "10-31")], harvest: [w("04-01", "12-31")] }),
    },
    note: "Sakata: under a tunnel, sow late October to early March and pick late December to April.",
    sources: [sakata(17, "komatsuna")],
  },
  lettuce: {
    difficulty: "easy",
    japan: {
      cold: { sowIndoors: [w("03-01", "07-20")], plantOut: [w("05-01", "08-05")], harvest: [w("06-01", "10-10")] },
      general: { sowIndoors: [w("02-21", "04-30"), w("07-21", "09-15")], plantOut: [w("04-01", "05-20"), w("08-11", "10-15")], harvest: [w("05-11", "07-10"), w("10-01", "12-31")] },
      warm: { sowIndoors: [w("01-21", "03-31"), w("08-11", "09-30")], plantOut: [w("03-11", "04-15"), w("09-01", "10-10")], harvest: [w("04-11", "06-15"), w("10-11", "12-31")] },
    },
    note: "Dates are Sakata's for leaf lettuce.",
    sources: [sakata(23, "lettuce")],
  },
  "broad-beans": {
    difficulty: "easy",
    japan: {
      cold: { sowIndoors: [w("02-01", "03-15"), w("10-01", "10-10")], plantOut: [w("03-01", "05-01"), w("11-01", "11-10")], harvest: [w("06-01", "07-20")] },
      general: { sowIndoors: [w("10-01", "10-10")], plantOut: [w("11-01", "11-15")], harvest: [w("05-11", "06-15")] },
      warm: { sowIndoors: [w("10-01", "10-20")], plantOut: [w("10-21", "11-05")], harvest: [w("04-21", "05-25")] },
    },
    sources: [sakata(10, "broad beans")],
  },
  "garden-pea": {
    japan: {
      cold: { sow: [w("03-11", "05-20"), w("07-01", "07-25")], harvest: [w("06-01", "08-05"), w("08-21", "10-10")] },
      general: { sow: [w("02-01", "03-15"), w("10-11", "11-25")], harvest: [w("04-11", "07-05")] },
      warm: { sow: [w("11-01", "11-25")], harvest: [w("03-21", "05-31")] },
    },
    sources: [sakata(9, "mangetout and sugar snap peas")],
  },
  "sugar-snap": {
    japan: {
      cold: { sow: [w("03-11", "05-20"), w("07-01", "07-25")], harvest: [w("06-01", "08-05"), w("08-21", "10-10")] },
      general: { sow: [w("02-01", "03-15"), w("10-11", "11-25")], harvest: [w("04-11", "07-05")] },
      warm: { sow: [w("11-01", "11-25")], harvest: [w("03-21", "05-31")] },
    },
    sources: [sakata(9, "mangetout and sugar snap peas")],
  },
  kale: {
    difficulty: "some-care",
    japan: mild({ sow: [w("02-01", "03-31"), w("07-01", "08-31")], harvest: [w("05-01", "07-15"), w("10-01", "03-31")] }),
    note: "Sakata gives warm-temperate dates only (spring sowing picked until mid-July, summer sowing until the end of March); the harvest starts are ours.",
    sources: [sakata(195, "kale")],
  },
  shiso: {
    difficulty: "very-easy",
    pot: { depthCm: 20, widthCm: 24 },
    japan: mild({ sowIndoors: [w("04-01", "06-10")], plantOut: [w("05-01", "06-30")], harvest: [w("06-21", "10-31")] }),
    sources: [sakata(192, "shiso")],
  },
  coriander: {
    difficulty: "very-easy",
    pot: { depthCm: 20, widthCm: 24 },
    japan: mild({ sow: [w("04-11", "08-15"), w("09-11", "10-15")] }),
    note: "Sakata: spring sowings flower 50–60 days after sowing; sow a few times for longer picking.",
    sources: [sakata(191, "coriander")],
  },
  potatoes: {
    difficulty: "easy",
    japan: mild({ plantOut: [w("02-21", "03-20")], harvest: [w("06-11", "07-10")] }),
    note: "Sakata's spring planting for warm-temperate places. An autumn planting needs autumn varieties (Dejima, Nishiyutaka); no dates given.",
    sources: [sakata(198, "potatoes")],
  },
  basil: {
    difficulty: "easy",
    // Sakata: sow from late April to May, once temperatures are steady and late frost is past; at its best July–August.
    japan: mild({ sow: [w("04-21", "05-31")], harvest: [w("07-01", "08-31")] }),
    note: "Sakata's dates in words, no region named (read as the general and warm zones); the harvest is its peak season, July–August. Before Golden Week it may still be too cold: a tunnel helps.",
    sources: [sakata(193, "basil")],
  },
  strawberries: {
    difficulty: "some-care",
    pot: { depthCm: 20, widthCm: 18 },
    // Sakata: plant March–April in spring or September–October in autumn; one-crop kinds are picked May–June.
    japan: mild({ plantOut: [w("03-01", "04-30"), w("09-01", "10-31")], harvest: [w("05-01", "06-30")] }),
    note: "Sakata's dates in words, no region named (read as the general and warm zones). The harvest is for one-crop kinds; everbearing kinds also crop in September–October.",
    sources: [sakata(200, "strawberries")],
  },

  // New crops (crops/new.ts): Japanese dates and facts.
  daikon: {
    difficulty: "some-care",
    japan: {
      cold: { sow: [w("03-11", "04-15"), w("08-01", "08-25")], harvest: [w("06-01", "07-10"), w("11-11", "12-15")] },
      general: { sow: [w("04-01", "04-25"), w("08-21", "09-30")], harvest: [w("06-01", "07-15"), w("10-01", "03-01")] },
      warm: { sow: [w("03-11", "04-15"), w("08-21", "09-30")], harvest: [w("05-11", "06-15"), w("10-01", "02-05")] },
    },
    sources: [sakata(25, "daikon")],
  },
  edamame: {
    difficulty: "some-care",
    japan: {
      cold: { sow: [w("05-11", "06-25")], harvest: [w("07-11", "10-05")] },
      general: { sow: [w("04-11", "06-05")], harvest: [w("06-11", "10-10")] },
      warm: { sow: [w("04-01", "06-05")], harvest: [w("06-21", "09-25")] },
    },
    sources: [sakata(6, "edamame")],
  },
  broccoli: {
    difficulty: "some-care",
    japan: {
      cold: { sowIndoors: [w("03-01", "04-15"), w("06-01", "07-25")], plantOut: [w("04-11", "05-25"), w("07-01", "08-25")], harvest: [w("06-01", "07-31"), w("09-11", "11-30")] },
      general: { sowIndoors: [w("02-01", "02-25"), w("07-11", "09-10")], plantOut: [w("03-21", "04-15"), w("08-11", "10-10")], harvest: [w("05-01", "06-10"), w("10-01", "03-31")] },
      warm: { sowIndoors: [w("01-21", "02-15"), w("07-21", "09-15")], plantOut: [w("03-01", "03-15"), w("08-21", "10-31")], harvest: [w("04-21", "05-10"), w("11-01", "03-31")] },
    },
    sources: [sakata(12, "broccoli")],
  },
  onions: {
    difficulty: "some-care",
    japan: {
      coldest: { sowIndoors: [w("02-21", "03-10")], plantOut: [w("04-21", "05-10")], harvest: [w("08-11", "09-30")] },
      cold: { sowIndoors: [w("08-11", "08-31")], plantOut: [w("10-11", "10-31")], harvest: [w("07-01", "07-31")] },
      general: { sowIndoors: [w("09-01", "10-05")], plantOut: [w("11-01", "12-10")], harvest: [w("04-01", "06-20")] },
      warm: { sowIndoors: [w("08-21", "10-05")], plantOut: [w("10-21", "12-10")], harvest: [w("03-01", "06-20")] },
    },
    note: "Raised from seed (Sakata). Hokkaido sows in spring; everywhere else sows in autumn and picks the next year.",
    sources: [sakata(29, "onions")],
  },
  turnips: {
    difficulty: "some-care",
    japan: {
      cold: { sow: [w("05-01", "08-20")], harvest: [w("06-01", "10-25")] },
      general: { sow: [w("04-11", "05-05"), w("07-01", "09-15")], harvest: [w("06-01", "06-30"), w("08-01", "11-15")] },
      warm: { sow: [w("04-01", "05-05"), w("08-01", "09-25")], harvest: [w("06-01", "06-30"), w("09-01", "12-20")] },
    },
    sources: [sakata(26, "turnips")],
  },
  sweetcorn: {
    difficulty: "some-care",
    japan: {
      coldest: { sow: [w("05-21", "06-10")], harvest: [w("09-01", "09-30")] },
      cold: { sow: [w("05-11", "06-15")], harvest: [w("08-11", "09-15")] },
      general: { sow: [w("04-11", "07-25")], harvest: [w("07-11", "10-15")] },
      warm: { sow: [w("03-21", "07-25")], harvest: [w("06-11", "10-15")] },
    },
    note: "Sakata's later sowings (from June) are for mid-early varieties.",
    sources: [sakata(3, "sweetcorn")],
  },
};

/** Words in `unsure` that a Japanese figure now answers. */
const FILLED: Record<keyof Fill, RegExp> = {
  difficulty: /^difficulty/,
  spacingCm: /^spacing\b/,
  pot: /^pot size/,
  daysToFirstPick: /^days to a first picking/,
};

/** A crop with its Japanese dates, and Sakata's figures where the RHS gave none. */
export function withJapan(c: Crop): Crop {
  const x = JAPAN[c.id];
  if (!x) return c;
  const out: Crop = { ...c, sources: [...c.sources, ...x.sources, ...(x.japan ? [ZONES_SOURCE] : [])] };
  if (x.japan) out.japan = x.japan;
  let unsure = c.unsure ?? [];
  for (const k of Object.keys(FILLED) as (keyof Fill)[]) {
    if (x[k] === undefined || c[k] !== undefined) continue;
    (out as unknown as Record<string, unknown>)[k] = x[k];
    unsure = unsure.filter((u) => !FILLED[k].test(u));
  }
  if (x.note) unsure = [...unsure, `Japan: ${x.note}`];
  out.unsure = unsure.length ? unsure : undefined;
  return out;
}
