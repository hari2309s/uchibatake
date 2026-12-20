/*
 * Applies the forecast to the field (the rules are in @uchibatake/core/weather): notices and
 * their jobs, the fleece job, shelter rhythm, and skipping outdoor watering after rain.
 */
import type { FieldDB } from "./data/db";
import { addTask, create, live, update } from "./data/repo";
import type { Notice, Planting, Space } from "@uchibatake/core/types";
import type { Forecast } from "@uchibatake/core/forecast";
import { parseIsoDate } from "@uchibatake/core/dates";
import { CLOSE_AT, closeWords, fleeceWords, FROST_AT, noticeJobs, OUTDOOR, read } from "@uchibatake/core/weather";

/**
 * Applies the forecast to the field, once per forecast: a notice (with its
 * jobs) for frost, heat or heavy rain, a fleece job before a frost night,
 * and outdoor watering skipped when it has already rained.
 */
export async function applyForecast(db: FieldDB, f: Forecast, householdId: string, today: string): Promise<void> {
  const [plantings, spaces, fish] = await Promise.all([live(db.plantings), live(db.spaces), live(db.fish)]);
  const r = read(f);
  const kinds: Notice["kind"][] = [...(r.frostTonight ? (["frost"] as const) : []), ...(r.heatToday ? (["heat"] as const) : []), ...(r.heavyRainToday ? (["rain"] as const) : [])];
  for (const kind of kinds) {
    const id = `weather:${kind}:${today}`;
    if (await db.notices.get(id)) continue;
    const jobs = noticeJobs(kind, plantings, spaces, fish);
    if (!jobs.length) continue; // nothing growing it applies to: no notice
    // Two runs at once: the second finds the notice already there (a ConstraintError), which is fine.
    await create(
      db.notices,
      { id, kind, for_date: today, low: kind === "frost" ? Math.round(r.low) : null, high: kind === "heat" ? Math.round(f.days[0].hi) : null, remind_at: kind === "frost" ? (f.days[0].sunset ? `${String(Math.max(0, Number(f.days[0].sunset.slice(0, 2)) - 1)).padStart(2, "0")}:00` : null) : null, checklist: jobs.map((text, i) => ({ id: String(i), text, done_at: null, done_by: null })) },
      householdId,
      { madeByRule: true }
    ).catch((e) => {
      if ((e as Error).name !== "ConstraintError") throw e;
    });
  }
  const outdoorGrowing = plantings.some((p) => p.status === "growing" && OUTDOOR(spaces.find((s) => s.id === p.space_id)));
  if (r.frostTonight && outdoorGrowing) {
    await addTask(db, {
      title: "Put the fleece by the door",
      // The same words a newer forecast gives it (core/night freshTask).
      ...fleeceWords(r.low),
      how: "Lay it over young and tender plants before dark, and take it off in the morning.",
      space_id: null,
      planting_ids: [],
      due_on: today,
      due_time: null,
      slot: "evening",
      assignee_id: null,
      done_at: null,
      done_by: null,
      snoozed_until: null,
      skipped_at: null,
      source: "weather",
      rule_key: `weather:fleece:${today}`,
    });
  }
  await shelterRhythm(db, f, spaces, plantings, today, r.frostTonight);
  if (r.rainedToday) {
    // Open jobs only (open_due is set on those alone), not every job ever done.
    for (const t of await db.tasks.orderBy("open_due").toArray()) {
      if (t.due_on > today || t.deleted_at || t.done_at || t.skipped_at || !/^water/i.test(t.title)) continue;
      if (!OUTDOOR(spaces.find((s) => s.id === t.space_id))) continue;
      await update(db.tasks, t.id, { skipped_at: Date.now(), why: "It rained today. The rain has it." });
    }
  }
}

/**
 * MC09: daily rhythm jobs for sheltered spaces, from the forecast.
 * - Air it on a mild, sunny day (RHS: ventilate "on mild and sunny days" so damp can't settle).
 * - Close it before dark on a near-frost night (2° or lower; a frost night has its notice instead).
 * - Read the thermometer, where the family keeps readings (a child's job if there's a child).
 */
async function shelterRhythm(db: FieldDB, f: Forecast, spaces: Space[], plantings: Planting[], today: string, frostTonight: boolean) {
  const growingIn = (s: Space) => plantings.some((p) => p.status === "growing" && p.space_id === s.id);
  const lidded = spaces.filter((s) => (s.shelter?.protections.includes("cold-frame") || s.shelter?.protections.includes("cloche")) && growingIn(s));
  const day = f.days[0];
  const tonight = f.days[1]?.lo ?? day?.lo;
  const base = { how: null, space_id: null, planting_ids: [], due_time: null, assignee_id: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "weather" as const };
  for (const s of lidded) {
    const what = s.shelter!.protections.includes("cold-frame") ? "cold frame" : "cloches";
    const lid = what === "cold frame" ? "Prop the lid open" : "Lift one side";
    if (day && day.hi >= 10 && day.rainChance < 50 && !frostTonight) {
      await addTask(db, { ...base, title: `Air the ${what}`, detail: `A mild day. ${lid} until mid-afternoon.`, why: "On mild, sunny days a little air keeps damp and mould away.", space_id: s.id, due_on: today, slot: "morning", rule_key: `shelter:air:${s.id}:${today}` });
    }
    // A near-frost; on a frost night the notice asks for it (a newer forecast deepening a near-frost keeps this job: core/night).
    if (typeof tonight === "number" && tonight <= CLOSE_AT && tonight > FROST_AT) {
      await addTask(db, { ...base, title: `Close the ${what}`, ...closeWords(tonight), why: "Shelter keeps a little of the day's warmth in overnight.", space_id: s.id, due_on: today, slot: "evening", rule_key: `shelter:close:${s.id}:${today}` });
    }
  }
  // The thermometer: where readings were kept in the last two weeks.
  const since = new Date(parseIsoDate(today).getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  const recent = (await db.readings.where("on").aboveOrEqual(since).toArray()).filter((x) => !x.deleted_at && x.source === "typed");
  const members = await live(db.members);
  const child = members.filter((m) => m.kind === "child").sort((a, b) => (a.age ?? 99) - (b.age ?? 99))[0];
  for (const sid of [...new Set(recent.map((x) => x.space_id))]) {
    const s = spaces.find((x) => x.id === sid);
    // Already read today: no job.
    if (!s || recent.some((x) => x.space_id === sid && x.on === today)) continue;
    await addTask(db, { ...base, title: child ? `${child.name} reads the ${s.name.toLowerCase()} thermometer` : `Read the ${s.name.toLowerCase()} thermometer`, detail: child ? "Read the low number to a grown-up." : "The coldest since you last reset it.", why: "A reading now and then shows how much warmer your shelter keeps.", space_id: s.id, assignee_id: child?.id ?? null, due_on: today, slot: "morning", rule_key: `shelter:thermo:${s.id}:${today}` });
  }
}
