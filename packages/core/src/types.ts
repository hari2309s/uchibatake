import type { ClimateType, GrowClimate, ProtectionId, SeasonTable } from "@uchibatake/content";

/*
 * Rows in the on-device database. Every synced row carries the same
 * bookkeeping so last-write-wins sync can be added later without a migration:
 *   updated_at  edit time (ms), always moving forward on this device
 *   deleted_at  soft delete (ms) or null
 *   dirty       1 = changed here and not yet pushed (IndexedDB can't index booleans)
 */
export interface Row {
  id: string;
  household_id: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  dirty: 0 | 1;
}

/** Fields the repo fills in; callers never pass them. */
export type Bookkeeping = keyof Row;
export type New<T extends Row> = Omit<T, Bookkeeping> & { id?: string };

export type Role = "owner" | "editor" | "helper";
export type KidMark = "leaf" | "bean" | "sprout";
export type MemberMark = { kind: "initial"; letter: string } | { kind: KidMark };

export interface Household extends Row {
  name: string;
  /** Neighbourhood or town shown in the header ("De Pijp"). */
  place: string;
  /** Street address the family typed (shown on Spaces). Stays on the device. */
  address: string | null;
  /** Rough area for weather, rounded to about 1 km. */
  area: { lat: number; lon: number } | null;
  climate: ClimateType | null;
  /** Shipped season table id ("amsterdam"), or null to compute from normals. */
  season_table: string | null;
  /** Seasons computed from this place's normals, when there's no shipped table. */
  seasons?: SeasonTable | null;
  /** Typical frost dates and monthly temperatures: crops' dates are worked out from them. */
  grow?: GrowClimate | null;
  /** ISO 3166 alpha-2 country ("NL"): which crops are popular here. */
  country?: string | null;
  /** "YYYY-MM-DD" the family started. */
  since: string;
  /** From onboarding (A 05, A 06). */
  people_count: number | null;
  likes: string[];
  diet: string[];
  experience: "never" | "some" | "veg" | "green-thumb" | null;
  /** When onboarding finished (ms); null while it's still going. */
  onboarded_at: number | null;
}

export interface Member extends Row {
  name: string;
  role: Role;
  kind: "adult" | "child";
  mark: MemberMark;
  age: number | null;
  /** Their part in the field ("Seed keeper", "snail patrol"). */
  note: string | null;
  /** The signed-in account this member is, once accounts exist. */
  user_id: string | null;
  sort: number;
}

export type SpaceType = "balcony" | "windowsill" | "rack" | "backyard" | "greenhouse" | "water";
/** A water space for fish (FI03): a pond, a tub, or a tub with plants growing on top. */
export type WaterKind = "pond" | "tub" | "tub-plants";
export type Facing = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
export type Sun = "full" | "part" | "shade";
export type Container = "pots" | "troughs" | "grow-bags" | "rail-planters";

export interface Space extends Row {
  name: string;
  type: SpaceType;
  facing: Facing | null;
  /** The three-times sun check (10, 13, 16 o'clock): true = sun. */
  sun_checks: { h10: boolean | null; h13: boolean | null; h16: boolean | null } | null;
  sun: Sun | null;
  size: "s" | "m" | "l" | null;
  /** "About 3 m by 1.2 m". */
  size_note: string | null;
  containers: Container[];
  /** "Open ground · clay soil". */
  ground: string | null;
  /** Pot positions on the ink-line plan, 0–1 across and down. */
  plan: { planting_id: string; x: number; y: number }[];
  rack: {
    shelves: number;
    medium: "water" | "soil";
    light: "yes" | "no" | "not-yet";
    light_on: string | null;
    light_off: string | null;
    /** What the family last saw, 0–1 (water-grown racks). No sensors: only what they record. */
    tank?: number | null;
    /** "YYYY-MM-DD" last fed, and how many days between feeds (from their feed's label). */
    fed_on?: string | null;
    feed_every?: number | null;
    /** The last pH they measured, if they do. */
    ph?: number | null;
  } | null;
  greenhouse: { heated: "no" | "frost" | "warm"; vents: ("roof" | "side")[] } | null;
  /** Water spaces only (FI03): the kind, its size, power for an air pump, and when it was filled (FI05). */
  water?: { kind: WaterKind; litres: number | null; depth_cm: number | null; pump: "yes" | "no" | "unsure"; filled_on: string | null } | null;
  /** Microclimate (MC03): the protections the family has or made, and a warm wall behind it. */
  shelter?: { protections: ProtectionId[]; warm_wall: boolean } | null;
  /** Indoors (MC05): how cold the room gets at night, as the family told us (°C). */
  night_low?: number | null;
  sort: number;
}

export type StartMethod = "seed" | "plant" | "scraps" | "existing";

export interface Planting extends Row {
  /** Catalogue crop, or null for the family's own plant (M08). */
  crop_id: string | null;
  own_name: string | null;
  /** "Kale by the door". */
  nickname: string | null;
  space_id: string;
  start_method: StartMethod;
  started_on: string;
  /** "planned": chosen for a later day; it becomes "growing" when its start job is ticked. */
  status: "planned" | "growing" | "ended" | "lost";
  ended_on: string | null;
  lost_cause: "cold" | "dry" | "pests" | "unsure" | null;
  /** "four young plants from the market". */
  quantity_note: string | null;
}

export interface Task extends Row {
  title: string;
  /** The short line under the title on Home. */
  detail: string | null;
  how: string | null;
  /** "Why today": every generated task explains itself. */
  why: string | null;
  space_id: string | null;
  planting_ids: string[];
  due_on: string;
  /** "19:00" when the time matters. */
  due_time: string | null;
  slot: "morning" | "evening" | null;
  assignee_id: string | null;
  done_at: number | null;
  done_by: string | null;
  snoozed_until: string | null;
  skipped_at: number | null;
  source: "rule" | "weather" | "user";
  /** Stable key for rule-made tasks, so a rule never adds the same job twice. */
  rule_key: string | null;
  /** A forecast job's temperature in °C (its text says it in °C): each phone shows it in its own unit. */
  temp_c?: number | null;
  /** K10: who a child's picking job is for (a member): once it's stamped, "Done. Ida has the chives." */
  for_id?: string | null;
  /**
   * Kept by the database itself (never set by hand, never shared): the day an open job is
   * due (its snooze if later), or absent once it's done or skipped. Lets "today's jobs"
   * read only open jobs and today's done ones, not every job ever made.
   */
  open_due?: string;
}

export interface Harvest extends Row {
  planting_id: string | null;
  crop_id: string | null;
  amount: number;
  unit: "count" | "g";
  /** Everyday measure ("a big colander"). */
  measure: string | null;
  picked_by: string[];
  picked_on: string;
  note: string | null;
  photo_ids: string[];
}

export type SealKind = "済" | "収" | "種" | "芽" | "魚";

export interface JournalEntry extends Row {
  writer_id: string;
  written_on: string;
  title: string | null;
  text: string;
  seal: SealKind | null;
  planting_ids: string[];
  space_ids: string[];
  photo_ids: string[];
  kind: "note" | "learned";
}

export interface Seed extends Row {
  crop_id: string | null;
  name: string;
  variety: string | null;
  source: "bought" | "saved";
  saved_by: string | null;
  /** "From the windowsill", "The fattest pods". */
  from_note: string | null;
  year: number;
  good_until: number | null;
}

export interface Reminder extends Row {
  title: string;
  on: string;
  time: string | null;
  repeat: "none" | "daily";
  task_id: string | null;
  planting_id: string | null;
  done_at: number | null;
  /** Made from a notice's "Remind me at …": it follows the notice (quiet once it's called off or all done). */
  notice_id?: string | null;
}

export interface Notice extends Row {
  kind: "frost" | "heat" | "rain";
  for_date: string;
  low: number | null;
  high: number | null;
  checklist: { id: string; text: string; done_at: number | null; done_by: string | null }[];
  remind_at: string | null;
}

export interface Photo extends Row {
  blob: Blob;
  /** A small copy for lists (journal pages), made on this phone. Never exported or sent: each phone makes its own. */
  thumb?: Blob;
  mime: string;
  width: number;
  height: number;
  owner_table: "harvests" | "journal_entries" | "plantings" | "spaces";
  owner_id: string;
}

/** Device settings (not synced). */
export interface Settings {
  units: "C" | "F";
  /** Which line leads on Home: the local season or Japan's microseason. */
  seasonLead: "local" | "japan";
  quietHours: { from: string; to: string };
  dailyRound: string | null;
  /** The daily note once a week instead: 0–6 (Sunday first, as Date.getDay). Null: every day. */
  noteWeekday: number | null;
  frostWarnings: boolean;
  /** K09: suggest things to grow from the kitchen list (off: no cards, and nothing is counted for them). */
  kitchenSuggest: boolean;
  /** K09: a list item the field has ready moves to From your field (off: it stays, with a soft line). */
  kitchenMove: boolean;
  /** The 収 stamp's soft thunk when a harvest is logged (silent anyway with the iPhone's ringer off). */
  stampSound: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  units: "C",
  seasonLead: "local",
  quietHours: { from: "21:00", to: "07:00" },
  dailyRound: "08:00",
  noteWeekday: null,
  frostWarnings: true,
  kitchenSuggest: true,
  kitchenMove: true,
  stampSound: true,
};

/**
 * A temperature reading for a space (MC04a, MC07a): a min/max thermometer
 * read and typed in, or (later) a sensor. °C; with the outside low then, from
 * the forecast, for "4° warmer than outside".
 */
export interface Reading extends Row {
  space_id: string;
  /** "YYYY-MM-DD": the night it covers (the morning it was read). */
  on: string;
  low: number | null;
  high: number | null;
  outside_low: number | null;
  /** Who read it (a member), or null. */
  by: string | null;
  source: "typed" | "sensor";
}

/** Fish in a water space (FI06): how many of which kind came home, and how it ended (FI15). */
export interface FishStock extends Row {
  space_id: string;
  /** Catalogue fish ("common-carp"). */
  fish_id: string;
  count: number;
  /** "YYYY-MM-DD" they came home. */
  home_on: string;
  /** Members who let them in. */
  by: string[];
  status: "home" | "ended";
  ended_on: string | null;
  end: "harvested" | "rehomed" | "died" | null;
}

/**
 * A row of the family's kitchen list (K01–K10). Sealed with the household key before it goes to
 * the server, so only the family's phones can read it (merge.ts SEALED_TABLES).
 * - "item": something to get. Open until it's in the bag or picked; then cleared (kept, so the
 *   list can count what a family buys often, K04).
 * - "plenty": the family has more of a crop than it can eat this week (K05).
 * - "not-for-us": a crop the family doesn't want suggested again (K04).
 * - "asked": a question the list asked about a crop, on the day (qty says which: "lots", K05's
 *   "Not this week"; "grow" / "grow-done", K04's card shown / answered), so every family phone
 *   waits the same. Older builds don't know the kind: they hold these rows until they update, and
 *   Settings there says some changes need a newer Uchibatake (true, and calm), even for a card only shown.
 */
export interface ListItem extends Row {
  kind: "item" | "plenty" | "not-for-us" | "asked";
  /** "Tomatoes"; for plenty, not-for-us and asked, the crop's name. */
  name: string;
  /** A quiet suffix ("2 tins"), or null. */
  qty: string | null;
  /** The catalogue crop this is, if the curated names say so. */
  crop_id: string | null;
  /** The member who added it. */
  added_by: string | null;
  /** "YYYY-MM-DD". */
  added_on: string;
  /** Ticked in the shop (ms): in the bag. */
  bought_at: number | null;
  /** Picked from the family's field instead ("YYYY-MM-DD"). */
  picked_on: string | null;
  /** Done with (ms): the bag emptied, picked, or a plenty or not-for-us mark taken back. Kept for counting. */
  cleared_at: number | null;
  /** "Keep buying": stays with the shop things until this day, though the field has it ("YYYY-MM-DD"). */
  buy_until: string | null;
  /** The recipe it was added from (K06). */
  recipe_id: string | null;
  /** A child's picking job made from it (K10). */
  task_id: string | null;
  /**
   * K10: that job's updated_at when the item last followed it (picked for its 済, or put back when the
   * 済 was taken back). The item follows only a newer change to the job, so a phone holding an older
   * copy never moves it. Only the job's own stamps are compared, never two phones' clocks. Absent on
   * rows from before (they're never moved back).
   */
  job_seen?: number | null;
}

/** A water check from a test kit (FI08). Values in mg/L; temperature in °C. Null: not measured. */
export interface WaterCheck extends Row {
  space_id: string;
  /** "YYYY-MM-DD". */
  on: string;
  temp: number | null;
  ammonia: number | null;
  nitrite: number | null;
  nitrate: number | null;
  ph: number | null;
  by: string | null;
}

/** What a sensor tells you (SN01). */
export type SensorKind = "air" | "soil" | "light" | "tank";
/** How it reaches the app (SN02): the family's home hub (Home Assistant), or Bluetooth on one phone. */
export type SensorVia = "hub" | "bluetooth";

/**
 * A sensor in a space (SN05–SN07). The row is the family's (shared like the
 * rest of the field); the connection that reads it lives on one phone only
 * (`reader`: that phone's id), with its address and key kept on that phone.
 */
export interface Sensor extends Row {
  space_id: string;
  kind: SensorKind;
  via: SensorVia;
  /** "by the tomatoes" (SN05): shows as "Greenhouse · by the tomatoes". */
  spot: string | null;
  /** Home Assistant entities, by what they measure. */
  entities: Partial<Record<SensorValue | "battery", string>>;
  /** The home hub's address it's read from. Kept on the reading phone only (merge.ts LOCAL_ONLY), like its key. */
  hub?: string | null;
  /** The phone that reads it (a device id kept on that phone). */
  reader: string;
  /** SN06: added to its temperature readings (°C), from the family's own thermometer. */
  offset_c: number;
  /** "YYYY-MM-DD" it was removed; its readings stay. */
  removed_on: string | null;
}

export type SensorValue = "temp" | "humidity" | "soil" | "lux" | "ph" | "ec" | "level";

/**
 * One hour of a sensor's readings (the mini history line, "last 24 hours",
 * notices). Id: `<sensor id>|<YYYY-MM-DDTHH>`, so every phone writes the same row.
 */
export interface SensorHour extends Row {
  sensor_id: string;
  space_id: string;
  /** Local "YYYY-MM-DDTHH". */
  hour: string;
  /** When the latest reading in this hour came (ms). */
  last_at: number;
  temp_min: number | null;
  temp_max: number | null;
  /** The latest value of each (°C, %, %, lux, pH, mS/cm, %). */
  temp: number | null;
  humidity: number | null;
  soil: number | null;
  lux: number | null;
  ph: number | null;
  ec: number | null;
  level: number | null;
  /** Battery, % (if the sensor says). */
  battery: number | null;
}
