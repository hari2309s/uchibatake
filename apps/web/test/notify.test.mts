import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB, setMeta } from "../src/lib/data/db.ts";
import { create } from "../src/lib/data/repo.ts";
import { sendDueNotes } from "../src/lib/notify.ts";
import type { Household, New, Notice, Task } from "@uchibatake/core/types";
import { roughArea } from "@uchibatake/core/place";
import { day, forecast } from "./make.mts";

/** Notes shown, as the browser would get them. */
const shown: { title: string; body: string }[] = [];
class FakeNotification {
  static permission = "granted";
  constructor(title: string, opts: { body: string }) {
    shown.push({ title, body: opts.body });
  }
}
(globalThis as unknown as { Notification: unknown }).Notification = FakeNotification;

let n = 0;
async function field() {
  const db = new FieldDB(`notify-${++n}`);
  const job = (id: string, title: string, over: Partial<Task> = {}) => create(db.tasks, { id, title, detail: null, how: null, why: null, space_id: null, planting_ids: [], due_on: "2026-12-07", due_time: null, slot: null, assignee_id: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "user", rule_key: null, ...over } as New<Task>, "h");
  await job("a", "Water the windowsill");
  await job("b", "Pick the kale", { done_at: Date.parse("2026-12-07T07:00:00") });
  await job("c", "Sow the peas", { due_on: "2026-12-10" });
  return db;
}
const at = (hhmm: string, day = "2026-12-07") => new Date(`${day}T${hhmm}:00`);

test("notes: the day's note comes once, after its hour, with the jobs still open", async () => {
  const db = await field();
  shown.length = 0;
  await sendDueNotes(db, at("07:30"));
  assert.equal(shown.length, 0, "not before its hour (08:00)");
  await sendDueNotes(db, at("08:10"));
  assert.deepEqual(shown, [{ title: "Today in the field", body: "One small thing: water the windowsill." }]);
  await sendDueNotes(db, at("09:00"));
  assert.equal(shown.length, 1, "once a day");
});

test("notes: once a week instead, on its day, about the week ahead", async () => {
  const db = await field();
  await setMeta(db, "settings", { noteWeekday: 1 }); // Mondays; 7 December 2026 is a Monday
  shown.length = 0;
  await sendDueNotes(db, at("08:10"));
  assert.deepEqual(shown.map((s) => s.title), ["This week in the field"]);
  assert.match(shown[0].body, /^2 small things/);
  shown.length = 0;
  await sendDueNotes(db, at("08:10", "2026-12-08"));
  assert.equal(shown.length, 0, "not on other days");
});

test("notes: quiet hours stay quiet; a frost warning comes from its time, once", async () => {
  const db = await field();
  await setMeta(db, "settings", { dailyRound: null });
  await create(db.notices, { id: "frost", kind: "frost", for_date: "2026-12-07", low: -2, high: null, remind_at: "16:00", checklist: [{ id: "0", text: "Fleece", done_at: null, done_by: null }] } as New<Notice>, "h");
  shown.length = 0;
  await sendDueNotes(db, at("15:00"));
  assert.equal(shown.length, 0, "not before an hour before sunset");
  await sendDueNotes(db, at("16:05"));
  assert.deepEqual(shown.map((s) => s.title), ["Frost tonight"]);
  await sendDueNotes(db, at("17:00"));
  assert.equal(shown.length, 1, "once");
  shown.length = 0;
  await sendDueNotes(db, at("22:00", "2026-12-08"));
  assert.equal(shown.length, 0, "quiet hours (21:00 to 07:00)");
});

test("notes: no frost warning once the newest forecast has called the frost off; it comes if the frost comes back", async () => {
  const db = await field();
  await setMeta(db, "settings", { dailyRound: null });
  await create(db.notices, { id: "weather:frost:2026-12-07", kind: "frost", for_date: "2026-12-07", low: -2, high: null, remind_at: "16:00", checklist: [{ id: "0", text: "Fleece", done_at: null, done_by: null }] } as New<Notice>, "h");
  await create(db.households, { id: "h", name: "Our field", place: "De Pijp", area: roughArea(52.3547, 4.8936) } as unknown as New<Household>, "h");
  const kept = (lows: number[], where = roughArea(52.3547, 4.8936)) => ({ ...forecast(lows.map((lo, i) => day(`2026-12-0${7 + i}`, { lo }))), ...where });
  // A mild forecast for somewhere else (before a move) says nothing about here.
  await setMeta(db, "forecast", kept([4, 3], roughArea(35.68, 139.69)));
  shown.length = 0;
  await sendDueNotes(db, at("16:05"));
  assert.deepEqual(shown.map((s) => s.title), ["Frost tonight"], "another place's forecast: the notice stands");
  await setMeta(db, "notesSent", {});
  await setMeta(db, "forecast", kept([4, 3]));
  shown.length = 0;
  await sendDueNotes(db, at("16:10"));
  assert.equal(shown.length, 0, "the frost is off here: no warning");
  await setMeta(db, "forecast", kept([4, -1]));
  await sendDueNotes(db, at("16:30"));
  assert.deepEqual(shown.map((s) => s.title), ["Frost tonight"]);
});
