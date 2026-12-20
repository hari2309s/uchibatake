import { addDays, isoDate } from "@uchibatake/core/dates";
import type { FieldDB } from "../data/db";
import { setMeta } from "../data/db";
import { demoHours, demoSensors } from "./sensors";
import { DEMO_AREA, DEMO_GROW } from "./place";
import { DEFAULT_SETTINGS, type Harvest, type Household, type JournalEntry, type Member, type Notice, type Planting, type Reading, type Reminder, type Seed, type Space, type Task, type FishStock, type WaterCheck, type ListItem } from "@uchibatake/core/types";

/*
 * The demo: Sam & Rosie's family in De Pijp, Amsterdam (Ida; Mira, Jules,
 * Fleur), the household the Washi & Sumi designs show (renamed at the owner's request). Rows have stable ids so tests
 * can find them. The story happens around 23 November ("Rainbows hide") of the
 * most recent year that has reached it; today's small jobs are dated today.
 *
 * Where the designs disagree with each other the choice is noted inline.
 */

export const DEMO_HOUSEHOLD = "demo-household";
export const M = { sam: "demo-sam", rosie: "demo-rosie", ida: "demo-ida", mira: "demo-mira", jules: "demo-jules", fleur: "demo-fleur" } as const;
export const S = { garden: "demo-garden", balcony: "demo-balcony", sill: "demo-sill", rack: "demo-rack", lightShelf: "demo-light-shelf", greenhouse: "demo-greenhouse", pond: "demo-pond" } as const;
export const P = {
  leeks: "demo-leeks",
  garlic: "demo-garlic",
  broadBeans: "demo-broad-beans",
  rhubarb: "demo-rhubarb",
  kale: "demo-kale",
  lambsLettuce: "demo-lambs-lettuce",
  spinach: "demo-spinach",
  strawberries: "demo-strawberries",
  greenOnions: "demo-green-onions",
  basil: "demo-basil",
  parsley: "demo-parsley",
  tomatoes: "demo-tomatoes",
  coriander: "demo-coriander",
  springBeans: "demo-spring-broad-beans",
  oldGarlic: "demo-last-years-garlic",
  // Hallway rack (S01), kitchen light shelf (S03), lean-to greenhouse (S04).
  rackPeaShoots: "demo-rack-pea-shoots",
  rackLettuce: "demo-rack-lettuce",
  rackBasil: "demo-rack-basil",
  rackParsley: "demo-rack-parsley",
  shelfBasil: "demo-shelf-basil",
  shelfCoriander: "demo-shelf-coriander",
  shelfChives: "demo-shelf-chives",
  ghLettuce: "demo-gh-lettuce",
  ghChard: "demo-gh-chard",
  ghMizuna: "demo-gh-mizuna",
  ghRunners: "demo-gh-runners",
} as const;

/** The story's year: the latest year whose 23 November has come. */
export function storyYear(now: Date): number {
  const y = now.getFullYear();
  return now >= new Date(y, 10, 23) ? y : y - 1;
}

export async function seedDemo(db: FieldDB, now: Date = new Date()): Promise<void> {
  const Y = storyYear(now);
  const d = (md: string, year = Y) => `${year}-${md}`;
  const today = isoDate(now);
  const t0 = new Date(Y, 5, 1).getTime();
  const base = { household_id: DEMO_HOUSEHOLD, created_at: t0, updated_at: t0, deleted_at: null, dirty: 0 as const };

  const household: Household = {
    ...base,
    id: DEMO_HOUSEHOLD,
    name: "Sam & Rosie's family",
    place: "De Pijp",
    address: "Tweede Jan Steenstraat 41-H",
    area: DEMO_AREA,
    climate: "temperate",
    season_table: "amsterdam",
    // De Pijp's typical frost dates and monthly temperatures (Open-Meteo archive, 1991–2020).
    grow: DEMO_GROW,
    country: "NL",
    since: d("06-01"),
    people_count: 6,
    likes: ["tomatoes", "herbs", "greens"],
    diet: [],
    experience: "some",
    onboarded_at: t0,
  };

  const member = (id: string, sort: number, m: Omit<Member, keyof typeof base | "id" | "sort" | "user_id">): Member => ({ ...base, id, sort, user_id: null, ...m });
  const members: Member[] = [
    member(M.sam, 0, { name: "Sam", role: "owner", kind: "adult", mark: { kind: "initial", letter: "S" }, age: null, note: "Looks after it all" }),
    member(M.rosie, 1, { name: "Rosie", role: "editor", kind: "adult", mark: { kind: "initial", letter: "R" }, age: null, note: null }),
    member(M.ida, 2, { name: "Ida", role: "helper", kind: "adult", mark: { kind: "initial", letter: "I" }, age: null, note: "Seed keeper" }),
    member(M.mira, 3, { name: "Mira", role: "helper", kind: "child", mark: { kind: "leaf" }, age: 9, note: "snail patrol" }),
    member(M.jules, 4, { name: "Jules", role: "helper", kind: "child", mark: { kind: "bean" }, age: 6, note: "windowsill waterer" }),
    member(M.fleur, 5, { name: "Fleur", role: "helper", kind: "child", mark: { kind: "sprout" }, age: 3, note: "leaf gatherer" }),
  ];

  const space = (id: string, sort: number, s: Omit<Space, keyof typeof base | "id" | "sort" | "rack" | "greenhouse">): Space => ({ ...base, id, sort, rack: null, greenhouse: null, ...s });
  const spaces: Space[] = [
    // Microclimates: fleece in the garden, a cold frame against the balcony's warm wall, a 14° windowsill.
    { ...space(S.garden, 0, { name: "Back garden", type: "backyard", facing: "S", sun_checks: null, sun: "full", size: "l", size_note: null, containers: [], ground: "Open ground · clay soil", plan: [] }), shelter: { protections: ["fleece"], warm_wall: false } },
    space(S.balcony, 1, {
      name: "Back balcony",
      type: "balcony",
      facing: "SW",
      sun_checks: { h10: false, h13: true, h16: true },
      sun: "full",
      size: "m",
      size_note: "About 3 m by 1.2 m",
      containers: ["troughs", "pots"],
      ground: null,
      shelter: { protections: ["cold-frame"], warm_wall: true },
      plan: [
        { planting_id: P.kale, x: 0.3, y: 0.18 },
        { planting_id: P.lambsLettuce, x: 0.8, y: 0.18 },
        { planting_id: P.spinach, x: 0.2, y: 0.62 },
        { planting_id: P.strawberries, x: 0.78, y: 0.66 },
      ],
    }),
    { ...space(S.sill, 2, { name: "Kitchen windowsill", type: "windowsill", facing: "E", sun_checks: null, sun: "part", size: "s", size_note: null, containers: ["pots"], ground: null, plan: [] }), night_low: 14 },
    {
      ...space(S.rack, 3, { name: "Hallway rack", type: "rack", facing: null, sun_checks: null, sun: null, size: "s", size_note: null, containers: [], ground: null, plan: [] }),
      rack: { shelves: 4, medium: "water", light: "yes", light_on: "06:00", light_off: "20:00", tank: 0.66, fed_on: addDays(today, -5), feed_every: 7, ph: 5.4 },
    },
    {
      ...space(S.lightShelf, 4, { name: "Kitchen light shelf", type: "rack", facing: null, sun_checks: null, sun: null, size: "s", size_note: null, containers: ["pots"], ground: null, plan: [] }),
      rack: { shelves: 1, medium: "soil", light: "yes", light_on: "06:00", light_off: "20:00" },
    },
    {
      ...space(S.greenhouse, 5, { name: "Lean-to greenhouse", type: "greenhouse", facing: "S", sun_checks: null, sun: "full", size: "m", size_note: "Against the back wall", containers: ["grow-bags"], ground: null, plan: [] }),
      greenhouse: { heated: "no", vents: ["roof"] },
    },
    // FI16b: the back garden pond, filled with rainwater in June; carp since August.
    {
      ...space(S.pond, 6, { name: "Back garden pond", type: "water", facing: null, sun_checks: null, sun: "part", size: null, size_note: null, containers: [], ground: null, plan: [] }),
      water: { kind: "pond", litres: 1800, depth_cm: 90, pump: "yes", filled_on: d("06-01") },
    },
  ];

  const planting = (id: string, p: Partial<Planting> & Pick<Planting, "crop_id" | "space_id" | "start_method" | "started_on">): Planting => ({
    ...base,
    id,
    own_name: null,
    nickname: null,
    status: "growing",
    ended_on: null,
    lost_cause: null,
    quantity_note: null,
    ...p,
  });
  const plantings: Planting[] = [
    // Back garden. (Revised puts the garlic here; M13's list says the balcony. Revised wins.)
    planting(P.leeks, { crop_id: "leeks", space_id: S.garden, start_method: "plant", started_on: d("06-15") }),
    planting(P.garlic, { crop_id: "garlic", space_id: S.garden, start_method: "seed", started_on: d("10-25") }),
    // Home says "Just sown"; 13a's reminders say they're sown on Saturday. Home wins: sown already.
    planting(P.broadBeans, { crop_id: "broad-beans", space_id: S.garden, start_method: "seed", started_on: addDays(d("11-23"), -9) }),
    planting(P.rhubarb, { crop_id: "rhubarb", space_id: S.garden, start_method: "existing", started_on: d("06-01") }),
    // Back balcony.
    planting(P.kale, { crop_id: "kale", space_id: S.balcony, start_method: "plant", started_on: d("09-10"), nickname: "Kale by the door", quantity_note: "four young plants from the market" }),
    planting(P.lambsLettuce, { crop_id: "lambs-lettuce", space_id: S.balcony, start_method: "seed", started_on: d("09-05") }),
    planting(P.spinach, { crop_id: "spinach", space_id: S.balcony, start_method: "seed", started_on: d("09-12") }),
    planting(P.strawberries, { crop_id: "strawberries", space_id: S.balcony, start_method: "existing", started_on: d("06-01") }),
    // Kitchen windowsill.
    planting(P.greenOnions, { crop_id: "green-onions", space_id: S.sill, start_method: "scraps", started_on: d("11-02") }),
    planting(P.basil, { crop_id: "basil", space_id: S.sill, start_method: "plant", started_on: d("05-20") }),
    planting(P.parsley, { crop_id: "parsley", space_id: S.sill, start_method: "seed", started_on: d("08-01") }),
    // Earlier this season, now ended.
    planting(P.tomatoes, { crop_id: "tomatoes", space_id: S.balcony, start_method: "plant", started_on: d("05-20"), status: "ended", ended_on: d("10-15"), nickname: "Cherry tomatoes" }),
    planting(P.coriander, { crop_id: "coriander", space_id: S.sill, start_method: "seed", started_on: d("06-10"), status: "ended", ended_on: d("11-20") }),
    planting(P.springBeans, { crop_id: "broad-beans", space_id: S.garden, start_method: "seed", started_on: d("03-20"), status: "ended", ended_on: d("07-31") }),
    planting(P.oldGarlic, { crop_id: "garlic", space_id: S.garden, start_method: "seed", started_on: d("11-01", Y - 1), status: "ended", ended_on: d("07-14") }),
    // Hallway rack: water-grown, under the grow light.
    planting(P.rackPeaShoots, { crop_id: "pea-shoots", space_id: S.rack, start_method: "seed", started_on: addDays(d("11-23"), -16) }),
    planting(P.rackLettuce, { crop_id: "lettuce", space_id: S.rack, start_method: "seed", started_on: d("10-10"), nickname: "Butter lettuce" }),
    planting(P.rackBasil, { crop_id: "basil", space_id: S.rack, start_method: "plant", started_on: d("09-20") }),
    planting(P.rackParsley, { crop_id: "parsley", space_id: S.rack, start_method: "seed", started_on: d("10-25") }),
    // Kitchen light shelf.
    planting(P.shelfBasil, { crop_id: "basil", space_id: S.lightShelf, start_method: "plant", started_on: d("10-01") }),
    planting(P.shelfCoriander, { crop_id: "coriander", space_id: S.lightShelf, start_method: "seed", started_on: d("10-20") }),
    planting(P.shelfChives, { crop_id: "chives", space_id: S.lightShelf, start_method: "plant", started_on: d("09-15") }),
    // Lean-to greenhouse, not heated.
    planting(P.ghLettuce, { crop_id: "lettuce", space_id: S.greenhouse, start_method: "seed", started_on: d("09-01"), nickname: "Winter lettuce" }),
    planting(P.ghChard, { crop_id: "chard", space_id: S.greenhouse, start_method: "seed", started_on: d("07-20") }),
    planting(P.ghMizuna, { crop_id: "mizuna", space_id: S.greenhouse, start_method: "seed", started_on: addDays(d("11-23"), -6) }),
    planting(P.ghRunners, { crop_id: "strawberries", space_id: S.greenhouse, start_method: "plant", started_on: d("09-05"), nickname: "Strawberry runners" }),
  ];

  let hn = 0;
  const harvest = (planting_id: string, crop_id: string, picked_on: string, amount: number, unit: Harvest["unit"], picked_by: string[], note: string | null = null, measure: string | null = null): Harvest => ({
    ...base,
    id: `demo-harvest-${++hn}`,
    planting_id,
    crop_id,
    picked_on,
    amount,
    unit,
    picked_by,
    note,
    measure,
    photo_ids: [],
  });
  const strawberryPickers = [M.fleur, M.mira, M.ida, M.fleur, M.jules, M.mira, M.fleur, M.ida, M.sam, M.fleur, M.mira, M.jules, M.ida, M.fleur];
  const harvests: Harvest[] = [
    // 14 strawberry pickings, about 140 berries (M12): Fleur first, on 2 June.
    ...strawberryPickers.map((who, i) => harvest(P.strawberries, "strawberries", addDays(d("06-02"), i * 4), i === 0 ? 1 : 10 + (i % 3), "count", [who], i === 0 ? "Eaten by Fleur before anyone saw" : null)),
    harvest(P.rhubarb, "rhubarb", d("06-05"), 600, "g", [M.ida]),
    harvest(P.rhubarb, "rhubarb", d("06-20"), 450, "g", [M.ida, M.fleur]),
    harvest(P.springBeans, "broad-beans", d("06-18"), 500, "g", [M.ida, M.jules], "Into Ida's soup"),
    harvest(P.springBeans, "broad-beans", d("06-29"), 800, "g", [M.jules]),
    harvest(P.springBeans, "broad-beans", d("07-10"), 700, "g", [M.sam, M.jules]),
    harvest(P.oldGarlic, "garlic", d("07-14"), 14, "count", [M.sam], "Hung to dry in the shed"),
    ...[0, 9, 18, 27, 36, 45, 54, 63, 72, 81].map((k, i) => harvest(P.tomatoes, "tomatoes", addDays(d("07-20"), k), 150 + (i % 4) * 50, "g", [i % 2 ? M.mira : M.rosie])),
    ...[0, 14, 28, 42, 56].map((k, i) => harvest(P.basil, "basil", addDays(d("06-25"), k), 30, "g", [i % 2 ? M.sam : M.ida])),
    harvest(P.greenOnions, "green-onions", d("11-12"), 20, "g", [M.ida]),
    harvest(P.greenOnions, "green-onions", d("11-18"), 20, "g", [M.ida]),
    harvest(P.kale, "kale", d("10-12"), 150, "g", [M.sam], "First small picking, for a pan of eggs."),
    harvest(P.lambsLettuce, "lambs-lettuce", d("11-19"), 80, "g", [M.rosie], "One small bowl, with walnuts.", "one small bowl"),
    harvest(P.kale, "kale", d("11-21"), 3, "count", [M.mira], "Three leaves, frosted."),
    harvest(P.ghLettuce, "lettuce", d("11-08"), 120, "g", [M.rosie]),
    harvest(P.ghLettuce, "lettuce", d("11-17"), 140, "g", [M.ida, M.fleur]),
    harvest(P.shelfBasil, "basil", d("11-15"), 15, "g", [M.ida]),
  ];

  let jn = 0;
  const entry = (written_on: string, writer_id: string, text: string, e: Partial<JournalEntry> = {}): JournalEntry => ({
    ...base,
    id: `demo-journal-${++jn}`,
    written_on,
    writer_id,
    text,
    title: null,
    seal: null,
    planting_ids: [],
    space_ids: [],
    photo_ids: [],
    kind: "note",
    ...e,
  });
  const journal: JournalEntry[] = [
    entry(d("06-01"), M.sam, "Filled the pond with rainwater, and let it settle for the summer.", { title: "The pond is filled", space_ids: [S.pond] }),
    entry(d("08-12"), M.rosie, "8 common carp into the back garden pond, let in by Rosie and Jules.", { title: "Our first fish are home", seal: "魚", space_ids: [S.pond] }),
    entry(d("09-10"), M.rosie, "Young plants into the big balcony box, planted by Jules and Mira.", { title: "Planted", seal: "芽", planting_ids: [P.kale], space_ids: [S.balcony] }),
    entry(d("10-02"), M.rosie, "Mira found the first caterpillars.", { title: "Growing", planting_ids: [P.kale] }),
    entry(d("10-28"), M.sam, "Full and dark, and taller than Fleur.", { title: "Full and dark", planting_ids: [P.kale] }),
    entry(d("11-03"), M.rosie, "Mira picked the caterpillars off by hand. No harm done.", { planting_ids: [P.kale] }),
    entry(d("11-12"), M.sam, "Nights dipped to 3°. It's on the kitchen sill now, beside the green onions.", { title: "The basil came inside", planting_ids: [P.basil], space_ids: [S.sill] }),
    entry(d("11-19"), M.rosie, "One small bowl, with walnuts. Fleur says it tastes like grass. That's rather the point.", { title: "First lamb's lettuce", seal: "収", planting_ids: [P.lambsLettuce] }),
    entry(d("11-21"), M.rosie, "Mira picked three leaves before school, still stiff with frost. Ida said her mother always waited for the first frost too. Stamppot tonight for all six of us.", {
      title: "The first frosted kale",
      seal: "収",
      planting_ids: [P.kale],
      space_ids: [S.balcony],
    }),
    entry(d("11-22"), M.ida, "“Rub the dry heads between your palms, like my mother did.” Enough for every pot next spring, and a jar for the kitchen.", {
      title: "Coriander seeds saved for spring",
      seal: "種",
      planting_ids: [P.coriander],
    }),
  ];

  const seed = (id: string, s: Omit<Seed, keyof typeof base | "id">): Seed => ({ ...base, id, ...s });
  const seeds: Seed[] = [
    seed("demo-seed-beans", { crop_id: "broad-beans", name: "Broad beans", variety: "Aquadulce Claudia", source: "bought", saved_by: null, from_note: null, year: Y - 1, good_until: Y + 2 }),
    seed("demo-seed-garlic", { crop_id: "garlic", name: "Garlic", variety: "Germidour bulbs", source: "bought", saved_by: null, from_note: null, year: Y, good_until: null }),
    seed("demo-seed-coriander", { crop_id: "coriander", name: "Coriander", variety: null, source: "saved", saved_by: M.ida, from_note: "From the windowsill", year: Y, good_until: Y + 3 }),
    seed("demo-seed-saved-beans", { crop_id: "broad-beans", name: "Broad beans", variety: null, source: "saved", saved_by: M.sam, from_note: "The fattest pods", year: Y, good_until: Y + 3 }),
    seed("demo-seed-lettuce", { crop_id: "lettuce", name: "Lettuce", variety: "Little Gem", source: "bought", saved_by: null, from_note: null, year: Y - 2, good_until: null }),
    seed("demo-seed-basil", { crop_id: "basil", name: "Basil", variety: "Genovese", source: "bought", saved_by: null, from_note: null, year: Y - 2, good_until: null }),
  ];

  const task = (id: string, t: Partial<Task> & Pick<Task, "title" | "due_on" | "source">): Task => ({
    ...base,
    created_at: now.getTime(),
    updated_at: now.getTime(),
    id,
    detail: null,
    how: null,
    why: null,
    space_id: null,
    planting_ids: [],
    due_time: null,
    slot: null,
    assignee_id: null,
    done_at: null,
    done_by: null,
    snoozed_until: null,
    skipped_at: null,
    rule_key: null,
    ...t,
  });
  const morning = new Date(now);
  morning.setHours(7, 40, 0, 0);
  const tasks: Task[] = [
    task("demo-task-thermometer", {
      title: "Fleur reads the back balcony thermometer",
      detail: "Read the low number to a grown-up.",
      why: "A reading now and then shows how much warmer the cold frame keeps.",
      due_on: today,
      source: "weather",
      space_id: S.balcony,
      planting_ids: [],
      slot: "morning",
      assignee_id: M.fleur,
    }),
    // Fish (FI09b, FI16b): the water was 6° at the last check, so a small pinch; the weekly check falls in two days.
    task("demo-task-feed-fish", {
      title: "Fleur feeds the fish",
      detail: "With a grown-up. Just a small pinch, if they come up for it.",
      why: "Cool water: they eat little.",
      due_on: today,
      source: "rule",
      space_id: S.pond,
      planting_ids: [],
      slot: "morning",
      assignee_id: M.fleur,
    }),
    task("demo-task-pond-check", {
      title: "Ida checks the pond water",
      detail: "A test kit and five minutes.",
      why: "Once a week while fish are in it.",
      due_on: addDays(today, 2),
      source: "rule",
      space_id: S.pond,
      planting_ids: [],
      assignee_id: M.ida,
    }),
    task("demo-task-fleece", {
      title: "Put the fleece by the balcony door",
      detail: "Ready for the spinach and the garden leeks when frost comes.",
      due_on: today,
      source: "weather",
      space_id: S.balcony,
      planting_ids: [P.spinach, P.leeks],
    }),
    task("demo-task-water-sill", {
      title: "Water the windowsill pots",
      detail: "The heating dries them out. The balcony can wait.",
      how: "Pour slowly at the base until a little runs into the saucer. Tip that out after ten minutes.",
      why: "The heating has been on since Friday and the top of the soil is dry to your knuckle.",
      due_on: today,
      source: "rule",
      space_id: S.sill,
      planting_ids: [P.basil, P.parsley, P.greenOnions],
      slot: "morning",
      assignee_id: M.jules,
    }),
    task("demo-task-snip-onions", {
      title: "Snip green onions for Ida's omelette",
      detail: "Done this morning. They'll grow back.",
      due_on: today,
      source: "user",
      planting_ids: [P.greenOnions],
      done_at: morning.getTime(),
      done_by: M.ida,
    }),
    task("demo-task-snails", {
      title: "Mira's job: a snail check",
      detail: "Round the garden beds after dark, with a torch.",
      due_on: today,
      source: "user",
      space_id: S.garden,
      slot: "evening",
      assignee_id: M.mira,
    }),
    // The week so far: small jobs already done (they make the "Who helped" strip on Family).
    ...(
      [
        [-6, "Water the windowsill", M.jules],
        [-5, "Snail check, after dark", M.mira],
        [-5, "Pick the outer kale leaves", M.ida],
        [-4, "Water the windowsill", M.jules],
        [-3, "Top up the rack's water", M.sam],
        [-3, "Open the greenhouse vents", M.rosie],
        [-2, "Gather leaves for the beds", M.fleur],
        [-2, "Water the windowsill", M.jules],
        [-1, "Snail check, after dark", M.mira],
        [-1, "Sow mizuna in the greenhouse", M.ida],
      ] as const
    ).map(([days, title, by], i) => {
      const day = addDays(today, days);
      const doneAt = new Date(`${day}T18:00:00`).getTime();
      return task(`demo-task-past-${i}`, { title, due_on: day, source: "user", done_at: doneAt, done_by: by, assignee_id: by });
    }),
    task("demo-task-leaves", {
      title: "Gather leaves for the beds",
      detail: "Saturday, with Ida.",
      due_on: addDays(today, (6 - now.getDay() + 7) % 7 || 7),
      source: "user",
      space_id: S.garden,
      assignee_id: M.fleur,
    }),
  ];

  const notices: Notice[] = [
    {
      ...base,
      id: "demo-notice-frost",
      kind: "frost",
      for_date: today,
      low: -2,
      high: 5,
      remind_at: "16:00",
      checklist: [
        { id: "frame", text: "Close the cold frame lid", done_at: null, done_by: null },
        { id: "fleece", text: "Lay fleece over the young broad beans in the garden", done_at: morning.getTime(), done_by: M.rosie },
        { id: "basil", text: "Slide the basil back from the window glass", done_at: null, done_by: null },
      ],
    },
  ];

  const reminders: Reminder[] = [
    { ...base, id: "demo-reminder-round", title: "Morning round: water the windowsill", on: today, time: "08:00", repeat: "daily", task_id: null, planting_id: null, done_at: morning.getTime() },
    { ...base, id: "demo-reminder-kale-photo", title: "A fresh photo of the kale", on: addDays(today, (4 - now.getDay() + 7) % 7 || 7), time: null, repeat: "none", task_id: null, planting_id: P.kale, done_at: null },
  ];

  // The balcony cold frame's min/max thermometer, read over the past week (about 4° warmer than outside).
  const readings: Reading[] = (
    [
      [1, 4, 11, 0, M.ida],
      [3, 3, 10, -1, M.mira],
      [5, 5, 12, 1, M.ida],
      [7, 4, 9, 0, M.ida],
    ] as const
  ).map(([ago, low, high, outside, by]) => ({ ...base, id: `demo-reading-${ago}`, space_id: S.balcony, on: addDays(today, -ago), low, high, outside_low: outside, by, source: "typed" as const }));

  // The pond: 8 carp (it holds up to 18 grown, at 5 kg per 1,000 L), home since August, and its water checks:
  // settling in June and July (nitrite gone, nitrate rising), then now and then with the fish.
  const fish: FishStock[] = [{ ...base, id: "demo-fish-carp", space_id: S.pond, fish_id: "common-carp", count: 8, home_on: d("08-12"), by: [M.rosie, M.jules], status: "home", ended_on: null, end: null }];
  const waterChecks: WaterCheck[] = (
    [
      [d("06-10"), 19, 2, 0, 0, 7.6, M.sam],
      [d("06-25"), 21, 1.5, 2, 5, 7.4, M.sam],
      [d("07-10"), 22, 1, 0.5, 10, 7.4, M.ida],
      [d("07-24"), 22, 0.5, 0, 15, 7.3, M.ida],
      [d("07-31"), 21, 0.25, 0, 25, 7.3, M.ida],
      [d("09-15"), 17, 0, 0, 20, 7.4, M.ida],
      [d("10-20"), 11, 0, 0, 15, 7.4, M.ida],
      [addDays(today, -12), 7, 0, 0, 15, 7.4, M.ida],
      [addDays(today, -5), 6, 0, 0, 10, 7.5, M.ida],
    ] as const
  ).map(([on, temp, ammonia, nitrite, nitrate, ph, by]) => ({ ...base, id: `demo-water-${on}`, space_id: S.pond, on, temp, ammonia, nitrite, nitrate, ph, by }));

  // The kitchen list: the week's shop things, and kale the balcony can give instead.
  const listItems: ListItem[] = (
    [
      ["oat-milk", "Oat milk", "2", null, M.rosie, -2],
      ["rice", "Rice", null, null, M.sam, -2],
      ["onions", "Onions", null, null, M.sam, -1],
      ["lemons", "Lemons", "3", null, M.ida, -1],
      ["kale", "Kale", null, "kale", M.rosie, 0],
    ] as const
  ).map(([id, name, qty, crop_id, added_by, ago], i) => ({
    ...base,
    created_at: base.created_at + i, // in the order they were added
    id: `demo-list-${id}`,
    kind: "item" as const,
    name,
    qty,
    crop_id,
    added_by,
    added_on: addDays(today, ago),
    bought_at: null,
    picked_on: null,
    cleared_at: null,
    buy_until: null,
    recipe_id: null,
    task_id: null,
  }));

  // The greenhouse and rack sensors, with a day of readings (lib/demo/sensors.ts).
  const sensors = demoSensors(base, today);
  const sensed = demoHours(sensors, now);

  await db.transaction("rw", [db.households, db.members, db.spaces, db.plantings, db.harvests, db.journal_entries, db.seeds, db.tasks, db.reminders, db.notices, db.readings, db.sensors, db.sensor_hours, db.fish, db.water_checks, db.list_items, db.meta], async () => {
    await db.households.put(household);
    await db.members.bulkPut(members);
    await db.spaces.bulkPut(spaces);
    await db.plantings.bulkPut(plantings);
    await db.harvests.bulkPut(harvests);
    await db.journal_entries.bulkPut(journal);
    await db.seeds.bulkPut(seeds);
    await db.tasks.bulkPut(tasks);
    await db.reminders.bulkPut(reminders);
    await db.notices.bulkPut(notices);
    await db.readings.bulkPut([...readings, ...sensed.readings]);
    await db.sensors.bulkPut(sensors);
    await db.sensor_hours.bulkPut(sensed.hours);
    await db.fish.bulkPut(fish);
    await db.water_checks.bulkPut(waterChecks);
    await db.list_items.bulkPut(listItems);
    await setMeta(db, "settings", DEFAULT_SETTINGS);
    await setMeta(db, "demoSeededOn", today);
  });
}
