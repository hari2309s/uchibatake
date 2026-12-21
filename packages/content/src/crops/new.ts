import type { Crop, Source, Window } from "./types.ts";
import { CSU, JOHNNYS_ARUGULA, NCSU_THYME, PURDUE, UNH, UNH_BLUEBERRIES, VT_EDAMAME } from "./more.ts";

/*
 * Crops added December 2026. UK and Dutch dates and growing facts come from the
 * RHS "grow your own" pages, read 13 December 2026, from the page text (the
 * month grids didn't come through). Month words become dates as in data.ts:
 * early = 1st, mid = 15th, late = 21st; "spring" = Mar–May, "summer" =
 * Jun–Aug, "autumn" = Sep–Nov. Japanese dates and difficulty: crops/japan.ts.
 * Frost-relative timing for everywhere else (added 21 December 2026): the
 * sources each one names, described in more.ts. Thyme has none yet: outside
 * mild maritime places and Japan it shows no dates (say less).
 */

const w = (from: string, to: string): Window => ({ from, to });
const rhs = (path: string, title: string): Source => ({ title: `RHS: ${title}`, url: `https://www.rhs.org.uk/${path}/grow-your-own` });
const NO_SCRAPS = { ok: false, why: "Not from scraps. Try green onions." };

export const NEW_CROPS: Crop[] = [
  {
    id: "daikon",
    countedOneByOne: true,
    name: "Daikon",
    aka: ["mooli", "oriental radish", "winter radish", "mu"],
    kind: "vegetable",
    sun: "full",
    spacingCm: 15,
    daysToFirstPick: 56,
    start: { seed: { ok: true }, plant: { ok: false, why: "Sow it where it grows: the long root doesn't like moving." }, scraps: NO_SCRAPS },
    windows: { temperate: { sow: [w("03-01", "08-31")], harvest: [w("08-21", "11-30")] } },
    // Elsewhere: radish's frost weeks (UNH: 2–4 weeks before the last frost; Purdue: in autumn, before the first).
    timing: { season: "cool", sow: [-4, -2], autumn: true },
    care: { pick: "From about eight weeks after sowing." },
    problems: [
      { id: "bolting", name: "Running to flower (bolting)", fixes: [] },
      { id: "flea-beetles", name: "Flea beetles", fixes: [] },
      { id: "slugs", name: "Slugs and snails", fixes: [] },
    ],
    popularIn: ["jp"],
    sources: [rhs("vegetables/radishes", "How to grow radishes (oriental radishes)"), UNH, PURDUE],
    unsure: ["pot size (the RHS says long roots need deep soil, and doesn't suggest containers)", "outside mild maritime places and Japan it follows the radish rule (UNH, Purdue): neither names daikon"],
  },
  {
    id: "edamame",
    name: "Edamame",
    aka: ["soya beans", "soybeans", "soy beans"],
    kind: "vegetable",
    sun: "full",
    spacingCm: 15,
    start: { seed: { ok: true }, plant: { ok: true }, scraps: { ok: false, why: "Not for beans. Try green onions or celery." } },
    windows: { temperate: { sowIndoors: [w("04-01", "05-31")], sow: [w("05-01", "06-30")], plantOut: [w("05-21", "06-14")], harvest: [w("08-21", "10-31")] } },
    // "In warm soil after the last frost… when soil temperatures have reached 65 F" (Virginia Tech).
    timing: { season: "warm", sow: [0, 2], sowWarmC: 18 },
    care: { pick: "Green pods, while the beans inside are plump." },
    problems: [
      { id: "slugs", name: "Slugs and snails", fixes: [] },
      { id: "downy-mildew", name: "Downy mildew", fixes: [] },
      { id: "powdery-mildew", name: "Powdery mildew", fixes: [] },
    ],
    popularIn: ["jp"],
    sources: [rhs("vegetables/soya-beans", "How to grow soya beans"), VT_EDAMAME],
    unsure: ["pot size", "days to a first picking", "the RHS says it needs a long hot summer to crop well; in cool places it may not"],
  },
  {
    id: "broccoli",
    keepsCropping: true, // "Then the side shoots for a couple of months more."
    name: "Broccoli",
    aka: ["calabrese", "burokkori"],
    kind: "vegetable",
    sun: "sun-or-part",
    spacingCm: 30,
    daysToFirstPick: 90,
    daysFromPlanting: 65, // Colorado State: 65 days "from transplants"
    start: { seed: { ok: true }, plant: { ok: true }, scraps: NO_SCRAPS },
    windows: { temperate: { sowIndoors: [w("03-01", "04-30")], sow: [w("04-01", "06-30")], harvest: [w("07-01", "10-31")] } },
    // Raised 4–6 weeks, set out 2–4 weeks before the last frost (UNH); sown in midsummer for autumn (Colorado State).
    timing: { season: "cool", indoorWeeks: [4, 6], plantOut: [-4, -2], autumn: true },
    care: { pick: "The main head while it's tight, then the side shoots for a couple of months more." },
    problems: [
      { id: "caterpillars", name: "Cabbage caterpillars", fixes: [] },
      { id: "club-root", name: "Club root", fixes: [] },
      { id: "flea-beetles", name: "Flea beetles", fixes: [] },
      { id: "pigeons", name: "Pigeons", fixes: [] },
      { id: "slugs", name: "Slugs and snails", fixes: [] },
    ],
    popularIn: ["eu", "jp"],
    sources: [rhs("vegetables/calabrese", "How to grow calabrese"), UNH, CSU],
    unsure: ["pot size", "plant-out dates (the RHS says when 10–15 cm tall)"],
  },
  {
    id: "onions",
    name: "Onions",
    aka: ["onion sets", "bulb onions", "tamanegi", "ui"],
    kind: "vegetable",
    sun: "full",
    spacingCm: 12,
    pot: { depthCm: 45, widthCm: 45 },
    // Colorado State: dry onions, "typical days to harvest" 110, from seed and from sets alike.
    daysToFirstPick: 110,
    daysFromPlanting: 110,
    start: { seed: { ok: true, why: "Possible indoors in late winter; sets are easier." }, plant: { ok: true, why: "Small bulbs called sets." }, scraps: NO_SCRAPS },
    windows: { temperate: { sowIndoors: [w("01-15", "03-14")], plantOut: [w("03-01", "04-14"), w("09-01", "11-30")], harvest: [w("06-01", "10-31")] } },
    // Raised 8–10 weeks, set out about 4 weeks before the last frost (UNH; Purdue: hardy, 4–6 weeks before).
    timing: { season: "cool", indoorWeeks: [8, 10], plantOut: [-4, -2] },
    problems: [
      { id: "allium-leaf-miner", name: "Allium leaf miner", fixes: [] },
      { id: "white-rot", name: "Onion white rot", fixes: [] },
      { id: "downy-mildew", name: "Downy mildew", fixes: [] },
      { id: "bolting", name: "Running to flower (bolting)", fixes: [] },
    ],
    popularIn: ["eu", "jp"],
    sources: [rhs("vegetables/onions", "How to grow onions"), UNH, PURDUE, CSU],
    unsure: ["autumn planting needs overwintering sets; the RHS gives no exact months"],
  },
  {
    id: "turnips",
    name: "Turnips",
    aka: ["kabu", "raapstelen", "navet"],
    kind: "vegetable",
    sun: "full",
    spacingCm: 15,
    pot: { widthCm: 40 },
    daysToFirstPick: 42,
    start: { seed: { ok: true }, plant: { ok: true }, scraps: NO_SCRAPS },
    windows: { temperate: { sow: [w("03-01", "08-15")], harvest: [w("05-01", "10-31")] } },
    // Sown 2–4 weeks before the last frost (UNH), and in autumn before the first (Purdue).
    timing: { season: "cool", sow: [-4, -2], autumn: true },
    care: { pick: "Early kinds from golf-ball to tennis-ball size; the leaves are good to eat too." },
    problems: [
      { id: "flea-beetles", name: "Flea beetles", fixes: [] },
      { id: "club-root", name: "Club root", fixes: [] },
      { id: "slugs", name: "Slugs and snails", fixes: [] },
      { id: "bolting", name: "Running to flower (bolting)", fixes: [] },
    ],
    popularIn: ["eu", "jp"],
    sources: [rhs("vegetables/turnips", "How to grow turnips"), UNH, PURDUE],
    unsure: ["harvest end (the RHS says maincrops from October onwards)"],
  },
  {
    id: "sweetcorn",
    countedOneByOne: true,
    name: "Sweetcorn",
    aka: ["sweet corn", "corn", "maize", "mais", "tomorokoshi"],
    kind: "vegetable",
    sun: "full",
    spacingCm: 40,
    // "Typical days to harvest: 60-90" (Colorado State): the shortest.
    daysToFirstPick: 60,
    start: { seed: { ok: true }, plant: { ok: true }, scraps: NO_SCRAPS },
    windows: { temperate: { sowIndoors: [w("04-15", "05-31")], plantOut: [w("05-21", "06-14")], harvest: [w("08-01", "09-30")] } },
    // Sown once the soil warms to 60 °F (UNH; Purdue: tender, after the last frost, soil at 60 °F).
    timing: { season: "warm", sowWarmC: 16 },
    problems: [
      { id: "birds", name: "Birds", fixes: [] },
      { id: "mice", name: "Mice", fixes: [] },
      { id: "slugs", name: "Slugs and snails", fixes: [] },
    ],
    popularIn: ["eu", "jp"],
    sources: [rhs("vegetables/sweetcorn", "How to grow sweetcorn"), UNH, PURDUE, CSU],
    unsure: ["pot size (the RHS: compact kinds, the bigger the container the better)", "harvest end (the RHS says from August onwards)"],
  },
  {
    id: "rocket",
    name: "Rocket",
    aka: ["arugula", "rucola", "roquette"],
    kind: "vegetable",
    difficulty: "very-easy", // RHS: "very easy to grow from seed"
    sun: "sun-or-part",
    spacingCm: 15,
    pot: { widthCm: 30 },
    daysToFirstPick: 28,
    start: { seed: { ok: true }, plant: { ok: true }, scraps: NO_SCRAPS },
    windows: { temperate: { sowIndoors: [w("02-01", "03-31"), w("08-01", "09-30")], sow: [w("04-01", "09-07")], harvest: [w("06-01", "10-31")] } },
    // "From early spring onward… every 2 weeks until 2-3 weeks before the first frost" (Johnny's).
    timing: { season: "cool", whenever: true, succession: true },
    care: { pick: "Young leaves from about a month after sowing; sow a little every few weeks." },
    problems: [
      { id: "flea-beetles", name: "Flea beetles", fixes: [] },
      { id: "slugs", name: "Slugs and snails", fixes: [] },
      { id: "bolting", name: "Running to flower (bolting)", fixes: [] },
    ],
    popularIn: ["eu"],
    sources: [rhs("vegetables/rocket", "How to grow rocket"), JOHNNYS_ARUGULA],
  },
  {
    id: "runner-beans",
    keepsCropping: true, // "Picking keeps them coming."
    name: "Runner beans",
    aka: ["pole beans", "pronkbonen"],
    kind: "vegetable",
    // RHS: "one of the easiest crops to grow"; climbing canes "15–30cm (6–12in) apart within each row".
    difficulty: "very-easy",
    spacingCm: 22,
    sun: "full",
    pot: { depthCm: 45, widthCm: 75 },
    start: { seed: { ok: true, why: "Big seeds, easy to handle." }, plant: { ok: true }, scraps: { ok: false, why: "Not for beans. Try green onions or celery." } },
    windows: { temperate: { sowIndoors: [w("04-15", "05-31")], sow: [w("05-15", "07-15")], plantOut: [w("05-21", "06-14")], harvest: [w("07-15", "09-30")] } },
    // Beans: after the last frost (UNH), once the soil is 60 °F (Purdue).
    timing: { season: "warm", sow: [0, 2], sowWarmC: 16 },
    care: { pick: "Every two or three days, before the beans swell; picking keeps them coming." },
    problems: [
      { id: "blackfly", name: "Blackfly", fixes: [] },
      { id: "slugs", name: "Slugs and snails", fixes: [] },
      { id: "red-spider-mite", name: "Red spider mite", fixes: [] },
    ],
    popularIn: ["eu"],
    sources: [rhs("vegetables/runner-beans", "How to grow runner beans"), UNH, PURDUE],
    unsure: ["harvest end (the RHS: about eight weeks or more from midsummer)"],
  },
  {
    id: "thyme",
    name: "Thyme",
    aka: ["tijm", "thym"],
    kind: "herb",
    difficulty: "easy", // RHS: "attractive, compact and easy to grow"
    sun: "full",
    spacingCm: 25,
    pot: { depthCm: 10, widthCm: 15 },
    firstPickYear: 2,
    start: { seed: { ok: true, why: "Slow: about a year to the first picking. A young plant is quicker." }, plant: { ok: true }, scraps: NO_SCRAPS },
    windows: { temperate: { sowIndoors: [w("03-01", "05-31")], plantOut: [w("04-15", "06-14")], harvest: [w("01-01", "12-31")] } },
    // "Transplanting or dividing is best done in the early spring" (NC State): as for crowns, once the ground can
    // be worked. NC State finds it "difficult to propagate common thyme from seeds": no sowing date elsewhere.
    timing: { season: "cool", plantOut: [-4, -2], plantOutWarmC: 1 },
    care: { water: "Little: it likes dry, free-draining soil and rots in the wet.", pick: "Sprigs all year; the new spring and summer growth tastes best." },
    problems: [{ id: "slugs", name: "Slugs and snails", fixes: [] }],
    popularIn: ["eu"],
    sources: [rhs("herbs/thyme", "How to grow thyme"), NCSU_THYME],
  },
  {
    id: "blueberries",
    name: "Blueberries",
    aka: ["bosbessen", "blauwe bessen", "myrtilles"],
    kind: "fruit",
    sun: "sun-or-part",
    spacingCm: 150,
    pot: { widthCm: 30 },
    start: { seed: { ok: false, why: "Grown from a bought plant." }, plant: { ok: true }, scraps: { ok: false, why: "Not from scraps." } },
    windows: { temperate: { plantOut: [w("10-15", "03-14")], harvest: [w("07-15", "09-30")] } },
    // "Set healthy 2 or 3-year old plants in early spring" (UNH): as for crowns, once the ground can be worked.
    timing: { season: "cool", plantOut: [-4, -2], plantOutWarmC: 1 },
    care: { water: "Keep the soil moist. They need acid (ericaceous) soil, pH 4.5–5.5." },
    problems: [
      { id: "birds", name: "Birds", fixes: [] },
      { id: "frost", name: "Late frosts", fixes: [] },
      { id: "vine-weevil", name: "Vine weevil (in pots)", fixes: [] },
    ],
    popularIn: ["eu", "jp"],
    sources: [rhs("fruit/blueberries", "How to grow blueberries"), UNH_BLUEBERRIES],
    unsure: ["harvest start (the RHS page summary: berries ripen from midsummer)", "a larger plant needs a 45–50 cm pot"],
  },
];
