import type { Source } from "./crops/types.ts";

/*
 * Fish (FI01–FI16): curated, sourced facts only. Every number here is in
 * docs/fish/phase0-sources.md with its source; anything without one is left
 * out, and the screens say less. Markets: the EU, the UK and Japan.
 */

export const FAO_AQUAPONICS: Source = { title: "FAO: Small-scale aquaponic food production (2014)", url: "https://openknowledge.fao.org/items/56712861-9706-4b04-b86d-b0778a903b23" };
export const FAO_CARP: Source = { title: "FAO: Cultured aquatic species, common carp", url: "https://www.fao.org/fishery/docs/CDrom/aquaculture/I1129m/file/en/en_commoncarp.htm" };
export const EU_IAS: Source = { title: "EU Implementing Regulation 2025/1422: update of the list of invasive alien species", url: "https://eur-lex.europa.eu/eli/reg_impl/2025/1422/oj/eng" };
export const UK_ILFA: Source = { title: "GOV.UK: Introduce or keep non-native fish and shellfish", url: "https://www.gov.uk/guidance/introduce-or-keep-non-native-fish-and-shellfish" };
export const JP_IAS: Source = { title: "Ministry of the Environment: invasive alien species list", url: "https://www.env.go.jp/nature/intro/2outline/list.html" };
export const JP_KHV: Source = { title: "Tokyo: koi herpesvirus and carp", url: "https://www.sangyo-rodo.metro.tokyo.lg.jp/nourin/khv_exp07.pdf" };
export const POND_FEED: Source = { title: "JBL PROPOND: feeding pond fish season by season", url: "https://www.jbl.de/en-ba/blog/detail/875" };
export const RHS_POND: Source = { title: "RHS: pond care", url: "https://www.rhs.org.uk/ponds/care" };
export const ENG_ORDER: Source = { title: "The Prohibition of Keeping or Release of Live Fish (Specified Species) (England) Order 2014", url: "https://www.legislation.gov.uk/uksi/2014/143/made" };
export const RSPCA_KILL: Source = { title: "RSPCA: the most humane way to kill a fish for eating", url: "https://kb.rspca.org.au/knowledge-base/what-is-the-most-humane-way-to-kill-a-fish-intended-for-eating/" };
export const CARP_STUN: Source = { title: "Stunning of common carp: a field and a laboratory study (BMC Veterinary Research, 2018)", url: "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6020363/" };

export type FishMarket = "eu" | "uk" | "jp";

const EU27 = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");

/** Which market's fish rules apply (ISO 3166 alpha-2); null where we have none. */
export function fishMarket(country: string | null | undefined): FishMarket | null {
  const c = (country ?? "").toUpperCase();
  if (c === "GB") return "uk";
  if (c === "JP") return "jp";
  return EU27.includes(c) ? "eu" : null;
}

export interface Fish {
  id: string;
  name: string;
  latin: string;
  /** Survives and grows best, water °C (FAO 589, Table 7.1). */
  survives: [number, number];
  best: [number, number];
  /** Where it can live in these markets: outdoors in ponds and tubs, or a heated tank indoors only. */
  where: "outdoors" | "indoors-heated";
  /** The weight it's ready at, in grams (FAO 589 Table 7.1; carp: the low end of 500–600 g). */
  harvestG: number;
  /** Harmful above, mg/L (FAO 589 Table 7.1). */
  limits: { ammonia: number; nitrite: number };
  /** Growth, in words from the source. */
  growth: string;
  /** One plain line on why it suits, or what it needs. */
  note: string;
  sources: Source[];
}

export const FISH: Fish[] = [
  {
    id: "common-carp",
    name: "Common carp",
    latin: "Cyprinus carpio",
    survives: [4, 34],
    best: [25, 30],
    where: "outdoors",
    harvestG: 500,
    limits: { ammonia: 1, nitrite: 1 },
    growth: "Slow outdoors: in cool climates, 2 to 4 summers to reach 1–2 kg. Ready when about 500–600 g.",
    note: "Hardy in cold water, and copes with water that isn't perfect.",
    sources: [FAO_AQUAPONICS, FAO_CARP],
  },
  {
    id: "rainbow-trout",
    name: "Rainbow trout",
    latin: "Oncorhynchus mykiss",
    survives: [10, 18],
    best: [14, 16],
    where: "outdoors",
    harvestG: 1000,
    limits: { ammonia: 0.5, nitrite: 0.3 },
    growth: "About 1 kg in 14–16 months, in cool water.",
    note: "Needs cool water full of air, a backup air pump, and clean water checked often. Growth falls above 21°.",
    sources: [FAO_AQUAPONICS],
  },
  {
    id: "nile-tilapia",
    name: "Nile tilapia",
    latin: "Oreochromis niloticus",
    survives: [14, 36],
    best: [27, 30],
    where: "indoors-heated",
    harvestG: 600,
    limits: { ammonia: 2, nitrite: 1 },
    growth: "About 600 g in 6–8 months, in warm water.",
    note: "Only in a heated tank indoors: it stops eating below 17° and dies below 12°.",
    sources: [FAO_AQUAPONICS],
  },
];

export const fishById = (id: string) => FISH.find((f) => f.id === id);

export interface FishRules {
  /** One or two plain sentences: what's fine, what isn't. */
  answer: string;
  /** A short form for the "elsewhere" rows. */
  short: string;
  /** Fish from FISH that can't be kept, or need a licence, here. */
  notHere: Record<string, string>;
  /** Fish elsewhere in the catalogue of ideas that can't be kept here (by common name). */
  banned: string[];
  /** Where we know there are more rules than we hold. */
  checkLocally: string;
  sources: Source[];
}

export const FISH_RULES: Record<FishMarket, FishRules> = {
  eu: {
    answer: "Common carp, rainbow trout and Nile tilapia aren't on the EU invasive species list. Pond loach was added in 2025, so it can't be kept.",
    short: "Carp, trout, tilapia fine; pond loach not",
    notHere: {},
    banned: ["Pond loach", "Pumpkinseed", "Black bullhead", "Topmouth gudgeon", "Mosquitofish", "Chinese sleeper", "Northern snakehead", "White perch"],
    checkLocally: "Your country may have its own rules too.",
    sources: [EU_IAS],
  },
  uk: {
    answer: "In England and Wales, common carp and rainbow trout need no licence. In England, tilapia and pond loach do, even in a tank indoors, and so do most other non-native fish.",
    short: "Carp and trout need no licence",
    notHere: { "nile-tilapia": "Needs a licence in England, even in a tank indoors." },
    banned: [],
    checkLocally: "Scotland and Northern Ireland have their own rules.",
    sources: [UK_ILFA, ENG_ORDER],
  },
  jp: {
    answer: "Carp, rainbow trout, tilapia and loach can be kept at home. European perch, bluegill, black bass, channel catfish, pike and zander are designated invasive species, so they can't be kept. Buy carp only where the seller knows where they came from, and never take carp from a river.",
    short: "Carp, trout, tilapia fine; perch, bluegill, bass not",
    notHere: {},
    banned: ["European perch", "Bluegill", "Black bass", "Channel catfish", "Pike", "Zander", "Ruffe", "Mosquitofish"],
    checkLocally: "Rules on moving carp differ by prefecture.",
    sources: [JP_IAS, JP_KHV],
  },
};

export const FISH_MARKET_NAMES: Record<FishMarket, string> = { eu: "EU", uk: "UK", jp: "Japan" };

/**
 * Feeding by water temperature (POND-FEED): cut back below about 10°, stop below about 5°.
 * "feeding" ≥ 10, "slow" 5–10, "resting" < 5.
 */
export function fishMonth(waterC: number): "feeding" | "slow" | "resting" {
  return waterC >= 10 ? "feeding" : waterC >= 5 ? "slow" : "resting";
}

/**
 * Harvest (FI12): a quick, humane end, for grown-ups. RSPCA (stun before bleeding; a forceful, accurate blow
 * just above the eyes; keep the fish in water until just before; check, and strike again if needed; bleed by
 * cutting the gills) and CARP_STUN (carp often need more than one blow; a wooden or plastic club).
 */
export const FISH_HARVEST = {
  have: ["A heavy wooden or plastic club", "A sharp knife", "A net and a wet cloth", "A bucket of pond water"],
  steps: [
    { heading: "Keep the fish in water until the moment.", detail: "Net one, and hold it firmly in the wet cloth, out of the water only now." },
    { heading: "One hard, quick blow to the top of the head, just above the eyes.", detail: "Firm and accurate: that makes it senseless at once." },
    { heading: "Check straight away. If it still moves, strike again at once.", detail: "Carp often need more than one blow." },
    { heading: "Then bleed it: cut through the gills.", detail: "Only once it's still. Then clean it and keep it cold." },
  ],
  never: "Never leave a fish to die out of water, on ice, or in iced water. It's slow, not kind.",
  sources: [RSPCA_KILL, CARP_STUN],
} as const;
