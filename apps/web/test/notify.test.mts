import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB, setMeta } from "../src/lib/data/db.ts";
import { create } from "../src/lib/data/repo.ts";
import { sendDueNotes } from "../src/lib/notify.ts";
import type { Household, New, Notice, Reminder, Task } from "@uchibatake/core/types";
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

/** A field with a rule-made frost notice for 7 December, here, and a way to set the forecast kept on the phone. */
async function frostField() {
  const db = await field();
  await setMeta(db, "settings", { dailyRound: null });
  await create(db.notices, { id: "weather:frost:2026-12-07", kind: "frost", for_date: "2026-12-07", low: -1, high: null, remind_at: "16:00", checklist: [{ id: "0", text: "Fleece", done_at: null, done_by: null }, { id: "1", text: "Pots in", done_at: null, done_by: null }] } as New<Notice>, "h");
  await create(db.households, { id: "h", name: "Our field", place: "De Pijp", area: roughArea(52.3547, 4.8936) } as unknown as New<Household>, "h");
  const keep = (lows: number[]) => setMeta(db, "forecast", { ...forecast(lows.map((lo, i) => day(`2026-12-0${7 + i}`, { lo }))), ...roughArea(52.3547, 4.8936) });
  return { db, keep };
}

test("notes: the frost warning says the newest low, not the one the notice was made with", async () => {
  const { db, keep } = await frostField();
  await keep([4, -6]);
  shown.length = 0;
  await sendDueNotes(db, at("16:05"));
  assert.deepEqual(shown, [{ title: "Frost tonight", body: "Down to −6°. 2 things before dark." }]);
});

test("notes: a warning sent, then the frost called off: one calm note; back again: one more, and no others", async () => {
  const { db, keep } = await frostField();
  await keep([4, -2]);
  shown.length = 0;
  await sendDueNotes(db, at("16:05"));
  await keep([4, 3]);
  await sendDueNotes(db, at("17:00"));
  await sendDueNotes(db, at("17:30"));
  assert.deepEqual(shown, [
    { title: "Frost tonight", body: "Down to −2°. 2 things before dark." },
    { title: "No frost tonight after all", body: "The forecast has warmed up: down to 3°. Nothing more needs doing for it." },
  ]);
  await keep([4, -1]);
  await sendDueNotes(db, at("18:00"));
  await keep([4, 2]);
  await sendDueNotes(db, at("18:30"));
  await keep([4, -3]);
  await sendDueNotes(db, at("19:00"));
  assert.deepEqual(shown.slice(2), [{ title: "Frost tonight after all", body: "Down to −1°. 2 things before dark." }], "back once, then no more back and forth");
});

test("notes: no 'Frost tonight after all' without a forecast that says so", async () => {
  const { db, keep } = await frostField();
  await keep([4, -2]);
  await sendDueNotes(db, at("16:05"));
  await keep([4, 3]);
  await sendDueNotes(db, at("17:00"));
  shown.length = 0;
  await db.meta.delete("forecast");
  await sendDueNotes(db, at("18:00"));
  assert.equal(shown.length, 0, "no forecast here (after a move, say) can't bring the frost back");
});

test("notes: the in-app daily note leaves out a night's job the forecast has called off, as Home does", async () => {
  const { db, keep } = await frostField();
  await setMeta(db, "settings", { frostWarnings: false });
  await create(db.tasks, { id: "fleece", title: "Put the fleece by the door", detail: null, how: null, why: null, space_id: null, planting_ids: [], due_on: "2026-12-07", due_time: null, slot: "evening", assignee_id: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "weather", rule_key: "weather:fleece:2026-12-07" } as New<Task>, "h");
  await keep([4, 3]);
  shown.length = 0;
  await sendDueNotes(db, at("08:10"));
  assert.deepEqual(shown, [{ title: "Today in the field", body: "One small thing: water the windowsill." }]);
});

test("notes: no 'after all' when no warning was sent, or with frost warnings off", async () => {
  const { db, keep } = await frostField();
  await keep([4, 3]);
  shown.length = 0;
  await sendDueNotes(db, at("16:05"));
  assert.equal(shown.length, 0, "called off before its time: nothing at all");
  await setMeta(db, "settings", { dailyRound: null, frostWarnings: false });
  await setMeta(db, "notesSent", { frost: "2026-12-07" });
  await sendDueNotes(db, at("17:00"));
  assert.equal(shown.length, 0);
});

test("notes: a notice's 'Remind me at' reminder follows it: none once the frost is off, the count as it is now", async () => {
  const { db, keep } = await frostField();
  await setMeta(db, "settings", { dailyRound: null, frostWarnings: false });
  const remind = (id: string, title: string, notice_id?: string) => create(db.reminders, { id, title, on: "2026-12-07", time: "16:00", repeat: "none", task_id: null, planting_id: null, done_at: null, ...(notice_id ? { notice_id } : {}) } as New<Reminder>, "h");
  await remind("linked", "Frost tonight: 2 things before dark", "weather:frost:2026-12-07");
  // Made by an older build, before reminders kept the link: found by its words.
  await remind("older", "Frost tonight: 2 things before dark");
  await remind("own", "Bring the washing in");
  await keep([4, 3]);
  shown.length = 0;
  await sendDueNotes(db, at("16:05"));
  assert.deepEqual(shown.map((s) => s.title), ["Bring the washing in"], "the frost is off: only the family's own reminder");
  // The frost back, one thing done since: the count as it is now.
  await setMeta(db, "notesSent", {});
  await keep([4, -2]);
  await db.notices.update("weather:frost:2026-12-07", { checklist: [{ id: "0", text: "Fleece", done_at: 1, done_by: null }, { id: "1", text: "Pots in", done_at: null, done_by: null }] });
  shown.length = 0;
  await sendDueNotes(db, at("16:10"));
  assert.deepEqual(shown.map((s) => s.title).sort(), ["Bring the washing in", "Frost tonight: 1 thing before dark", "Frost tonight: 1 thing before dark"]);
});
