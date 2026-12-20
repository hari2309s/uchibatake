import type { FishStock, Harvest, Household, JournalEntry, ListItem, Member, Notice, Planting, Reading, Reminder, Row, Seed, Sensor, SensorHour, Space, Task, WaterCheck } from "./types.ts";
import { isRow, localOnlyFields, type SharedTable } from "./merge.ts";

/*
 * What a row of each shared table must look like before it's written into this phone's field,
 * wherever it comes from: the server, another phone at home, a field file, an import. The
 * envelope check (isRow) only knows a row's id and times; screens rely on the rest (a plant's
 * start day is a string, a job's plants are a list), and a family's phones can run different
 * builds while an update waits to be opened.
 *
 * - Every field of every table is listed: the compiler refuses a table that misses one, or that
 *   marks an optional field (`?` in types.ts) as required or the other way round.
 * - Lists of words (a space's kind, a plant's status) must be words this build knows: a newer
 *   build's new kind waits until this phone updates (server sync then reads it again).
 * - Extra fields pass (an older build keeps what a newer one added); nested objects are only
 *   checked to be objects.
 * - A deleted row only needs its envelope: it's never shown.
 * - A phone's own fields (merge.ts localOnlyFields: the street address, …) may be absent: they
 *   never travel to family phones, and each phone keeps its own.
 *
 * Fields added later are always optional (types.ts), so rows written by older builds pass.
 */

/** "string", "number" (finite), "boolean", "object", "array", "strings" (a list of strings); "?" also allows null. */
type Kind = "string" | "number" | "boolean" | "object" | "array" | "strings";
type Spec<V> = Kind | `${Kind}?` | readonly (Extract<V, string> | (null extends V ? null : never))[];
/** An optional field (`name?:` in types.ts): may be absent; when there, as `spec`. */
interface Opt<V> {
  opt: Spec<NonNullable<V> | (null extends V ? null : never)>;
}
type Shape<T extends Row> = { [K in Exclude<keyof T, keyof Row>]-?: undefined extends T[K] ? Opt<T[K]> : Spec<T[K]> };

const opt = <V>(spec: Opt<V>["opt"]): Opt<V> => ({ opt: spec });

const households: Shape<Household> = {
  name: "string",
  place: "string",
  address: "string?",
  area: "object?",
  climate: "string?",
  season_table: "string?",
  seasons: opt("object?"),
  grow: opt("object?"),
  country: opt("string?"),
  since: "string",
  people_count: "number?",
  likes: "strings",
  diet: "strings",
  experience: ["never", "some", "veg", "green-thumb", null],
  onboarded_at: "number?",
};

const members: Shape<Member> = {
  name: "string",
  role: ["owner", "editor", "helper"],
  kind: ["adult", "child"],
  mark: "object",
  age: "number?",
  note: "string?",
  user_id: "string?",
  sort: "number",
};

const spaces: Shape<Space> = {
  name: "string",
  type: ["balcony", "windowsill", "rack", "backyard", "greenhouse", "water"],
  facing: ["N", "NE", "E", "SE", "S", "SW", "W", "NW", null],
  sun_checks: "object?",
  sun: ["full", "part", "shade", null],
  size: ["s", "m", "l", null],
  size_note: "string?",
  containers: "strings",
  ground: "string?",
  plan: "array",
  rack: "object?",
  greenhouse: "object?",
  water: opt("object?"),
  shelter: opt("object?"),
  night_low: opt("number?"),
  sort: "number",
};

const plantings: Shape<Planting> = {
  crop_id: "string?",
  own_name: "string?",
  nickname: "string?",
  space_id: "string",
  start_method: ["seed", "plant", "scraps", "existing"],
  started_on: "string",
  status: ["planned", "growing", "ended", "lost"],
  ended_on: "string?",
  lost_cause: ["cold", "dry", "pests", "unsure", null],
  quantity_note: "string?",
};

const tasks: Shape<Task> = {
  title: "string",
  detail: "string?",
  how: "string?",
  why: "string?",
  space_id: "string?",
  planting_ids: "strings",
  due_on: "string",
  due_time: "string?",
  slot: ["morning", "evening", null],
  assignee_id: "string?",
  done_at: "number?",
  done_by: "string?",
  snoozed_until: "string?",
  skipped_at: "number?",
  source: ["rule", "weather", "user"],
  rule_key: "string?",
  temp_c: opt("number?"),
  for_id: opt("string?"),
  open_due: opt("string"),
};

const harvests: Shape<Harvest> = {
  planting_id: "string?",
  crop_id: "string?",
  amount: "number",
  unit: ["count", "g"],
  measure: "string?",
  picked_by: "strings",
  picked_on: "string",
  note: "string?",
  photo_ids: "strings",
};

const journal_entries: Shape<JournalEntry> = {
  writer_id: "string",
  written_on: "string",
  title: "string?",
  text: "string",
  seal: ["済", "収", "種", "芽", "魚", null],
  planting_ids: "strings",
  space_ids: "strings",
  photo_ids: "strings",
  kind: ["note", "learned"],
};

const seeds: Shape<Seed> = {
  crop_id: "string?",
  name: "string",
  variety: "string?",
  source: ["bought", "saved"],
  saved_by: "string?",
  from_note: "string?",
  year: "number",
  good_until: "number?",
};

const reminders: Shape<Reminder> = {
  title: "string",
  on: "string",
  time: "string?",
  repeat: ["none", "daily"],
  task_id: "string?",
  planting_id: "string?",
  done_at: "number?",
  notice_id: opt("string?"),
};

const notices: Shape<Notice> = {
  kind: ["frost", "heat", "rain"],
  for_date: "string",
  low: "number?",
  high: "number?",
  checklist: "array",
  remind_at: "string?",
};

const readings: Shape<Reading> = {
  space_id: "string",
  on: "string",
  low: "number?",
  high: "number?",
  outside_low: "number?",
  by: "string?",
  source: ["typed", "sensor"],
};

const sensors: Shape<Sensor> = {
  space_id: "string",
  kind: ["air", "soil", "light", "tank"],
  via: ["hub", "bluetooth"],
  spot: "string?",
  entities: "object",
  hub: opt("string?"),
  reader: "string",
  offset_c: "number",
  removed_on: "string?",
};

const sensor_hours: Shape<SensorHour> = {
  sensor_id: "string",
  space_id: "string",
  hour: "string",
  last_at: "number",
  temp_min: "number?",
  temp_max: "number?",
  temp: "number?",
  humidity: "number?",
  soil: "number?",
  lux: "number?",
  ph: "number?",
  ec: "number?",
  level: "number?",
  battery: "number?",
};

const fish: Shape<FishStock> = {
  space_id: "string",
  fish_id: "string",
  count: "number",
  home_on: "string",
  by: "strings",
  status: ["home", "ended"],
  ended_on: "string?",
  end: ["harvested", "rehomed", "died", null],
};

const water_checks: Shape<WaterCheck> = {
  space_id: "string",
  on: "string",
  temp: "number?",
  ammonia: "number?",
  nitrite: "number?",
  nitrate: "number?",
  ph: "number?",
  by: "string?",
};

const list_items: Shape<ListItem> = {
  kind: ["item", "plenty", "not-for-us", "asked"],
  name: "string",
  qty: "string?",
  crop_id: "string?",
  added_by: "string?",
  added_on: "string",
  bought_at: "number?",
  picked_on: "string?",
  cleared_at: "number?",
  buy_until: "string?",
  recipe_id: "string?",
  task_id: "string?",
  job_seen: opt("number?"),
};

type AnySpec = Kind | `${Kind}?` | readonly (string | null)[];
const SHAPES: Record<SharedTable, Record<string, AnySpec | { opt: AnySpec }>> = {
  households,
  members,
  spaces,
  plantings,
  tasks,
  harvests,
  journal_entries,
  seeds,
  reminders,
  notices,
  readings,
  sensors,
  sensor_hours,
  fish,
  water_checks,
  list_items,
};

function fits(v: unknown, spec: AnySpec): boolean {
  if (typeof spec !== "string") return spec.includes(v as string | null);
  const nullable = spec.endsWith("?");
  if (v === null) return nullable;
  switch (nullable ? spec.slice(0, -1) : spec) {
    case "string":
      return typeof v === "string";
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "boolean":
      return typeof v === "boolean";
    case "object":
      return !!v && typeof v === "object" && !Array.isArray(v);
    case "array":
      return Array.isArray(v);
    case "strings":
      return Array.isArray(v) && v.every((x) => typeof x === "string");
    default:
      return false;
  }
}

/** Why a row of table `t` doesn't fit this build, or null when it does (for tests and notes). */
export function misfit(t: SharedTable, v: unknown): string | null {
  if (!isRow(v)) return "not a row";
  if (v.deleted_at) return null;
  const r = v as unknown as Record<string, unknown>;
  const own = localOnlyFields(t);
  for (const [field, spec] of Object.entries(SHAPES[t])) {
    const optional = (typeof spec === "object" && "opt" in spec) || own.includes(field);
    const s = typeof spec === "object" && "opt" in spec ? (spec as { opt: AnySpec }).opt : (spec as AnySpec);
    if (r[field] === undefined) {
      if (optional) continue;
      return `${field} missing`;
    }
    if (!fits(r[field], s)) return `${field} doesn't fit`;
  }
  return null;
}

/** Is this a row of table `t` as this build knows it? (isRow, and every field it relies on.) */
export const isRowOf = (t: SharedTable, v: unknown): v is Row => misfit(t, v) === null;
