import { assert, test } from "./t.mts";
import { closedAppNote, frostWarningBody, isQuiet, jobsLine, openThisWeek, openToday, weekLine } from "../src/notes.ts";
import type { Notice, Task } from "../src/types.ts";

const task = (id: string, over: Partial<Task> = {}): Task =>
  ({ id, household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0, title: "Water the windowsill", detail: null, how: null, why: null, space_id: null, planting_ids: [], due_on: "2026-12-06", due_time: null, slot: null, assignee_id: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "user", rule_key: null, ...over }) as Task;
const frost = (over: Partial<Notice> = {}): Notice =>
  ({ id: "weather:frost:2026-12-06", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0, kind: "frost", for_date: "2026-12-06", low: -2, high: null, remind_at: "16:00", checklist: [{ id: "0", text: "Fleece", done_at: null, done_by: null }, { id: "1", text: "Pots in", done_at: 1, done_by: null }], ...over }) as Notice;
const today = "2026-12-06";

test("notes: the jobs line, as the open app and the worker both say it", () => {
  assert.equal(jobsLine([]), null);
  assert.equal(jobsLine([{ title: "Water the windowsill" }]), "One small thing: water the windowsill.");
  assert.equal(jobsLine([{ title: "a" }, { title: "b" }, { title: "c" }]), "3 small things today. No rush.");
});

test("notes: open today means Home's jobs, not done: carried over and snoozed in, skipped and later out", () => {
  const ids = openToday([task("today"), task("old", { due_on: "2026-12-01" }), task("done", { done_at: Date.parse("2026-12-06T08:00:00") }), task("skipped", { skipped_at: 1 }), task("later", { due_on: "2026-12-08" }), task("snoozed", { snoozed_until: "2026-12-07" })], today).map((t) => t.id);
  assert.deepEqual(ids.sort(), ["old", "today"]);
});

test("notes: a job made for its day only doesn't carry over: yesterday's fleece never sits beside today's jobs", () => {
  const ids = (tasks: Task[]) => openToday(tasks, today).map((t) => t.id).sort();
  const yesterday = "2026-12-05";
  const old = [
    task("fleece", { due_on: yesterday, rule_key: `weather:fleece:${yesterday}`, source: "weather" }),
    task("close", { due_on: yesterday, rule_key: `shelter:close:s1:${yesterday}`, source: "weather" }),
    task("air", { due_on: yesterday, rule_key: `shelter:air:s1:${yesterday}`, source: "weather" }),
    task("thermo", { due_on: yesterday, rule_key: `shelter:thermo:s1:${yesterday}`, source: "weather" }),
    task("feed", { due_on: yesterday, rule_key: `fish:feed:pond:${yesterday}`, source: "rule" }),
    task("temp", { due_on: yesterday, rule_key: `fish:temp:pond:${yesterday}`, source: "rule" }),
  ];
  assert.deepEqual(ids(old), [], "each day makes its own (or none)");
  // Today's own, and the ones that do carry over: the weekly water check, sowing, the family's own jobs.
  const carried = [task("water-check", { due_on: yesterday, rule_key: `water-check:pond:${yesterday}` }), task("sow", { due_on: yesterday, rule_key: "start:p1" }), task("own", { due_on: yesterday })];
  assert.deepEqual(ids([...carried, task("tonight", { rule_key: `weather:fleece:${today}` })]), ["own", "sow", "tonight", "water-check"]);
  // Put off to the next day anyway (an older build offered "Tomorrow"), it doesn't come back with last night's words.
  assert.deepEqual(ids([task("moved", { due_on: yesterday, snoozed_until: today, rule_key: `weather:fleece:${yesterday}` })]), []);
});

test("notes: the frost warning counts what's left before dark, in the family's units", () => {
  assert.equal(frostWarningBody(frost(), "C"), "Down to −2°. 1 thing before dark.");
  assert.equal(frostWarningBody(frost({ checklist: [] }), "F"), "Down to 28°. Everything's done.");
  assert.equal(frostWarningBody(frost({ low: null }), "C"), "1 thing before dark.");
});

test("notes: the closed-app note: frost leads (the notice, else the forecast), else today's jobs, never empty", () => {
  const base = { tasks: [task("a")], notices: [] as Notice[], today, units: "C" as const, frostWarnings: true, lowTonight: null };
  assert.deepEqual(closedAppNote(base), { title: "Today in the field", body: "One small thing: water the windowsill.", url: "/" });
  assert.deepEqual(closedAppNote({ ...base, notices: [frost()] }), { title: "Frost tonight", body: "Down to −2°. One small thing: water the windowsill.", url: "/notice/weather:frost:2026-12-06" });
  assert.deepEqual(closedAppNote({ ...base, lowTonight: -1 }), { title: "Frost tonight", body: "Down to −1°. One small thing: water the windowsill.", url: "/" });
  assert.equal(closedAppNote({ ...base, lowTonight: 2 }).title, "Today in the field", "above freezing: no frost line");
  assert.equal(closedAppNote({ ...base, notices: [frost()], frostWarnings: false }).title, "Today in the field", "frost warnings off");
  // The forecast read just now calls off a frost notice made from an earlier one; it can also deepen it.
  assert.equal(closedAppNote({ ...base, notices: [frost()], lowTonight: 3 }).title, "Today in the field", "the frost is off");
  assert.deepEqual(closedAppNote({ ...base, notices: [frost()], lowTonight: -4 }), { title: "Frost tonight", body: "Down to −4°. One small thing: water the windowsill.", url: "/notice/weather:frost:2026-12-06" });
  // Called off, its fleece job isn't counted; a notice the rules didn't make (the demo's) keeps its own low.
  const fleece = task("f", { title: "Put the fleece by the door", rule_key: "weather:fleece:2026-12-06" });
  assert.equal(closedAppNote({ ...base, tasks: [base.tasks[0], fleece], notices: [frost()], lowTonight: 3 }).body, "One small thing: water the windowsill.");
  assert.equal(closedAppNote({ ...base, notices: [frost({ id: "demo-notice-frost" })], lowTonight: 3 }).title, "Frost tonight");
  // Closing a cold frame follows tonight's low too: asked on a near-frost, not once it's gone mild.
  const close = task("c", { title: "Close the cold frame", rule_key: "shelter:close:s1:2026-12-06" });
  assert.equal(closedAppNote({ ...base, tasks: [base.tasks[0], close], lowTonight: 1 }).body, "2 small things today. No rush.");
  assert.equal(closedAppNote({ ...base, tasks: [base.tasks[0], close], lowTonight: 6 }).body, "One small thing: water the windowsill.");
  assert.equal(closedAppNote({ ...base, tasks: [] }).body, "Nothing to do today. The field is resting.");
});

test("notes: quiet hours, including across midnight", () => {
  const q = { from: "21:00", to: "07:00" };
  assert.equal(isQuiet(new Date(2026, 11, 6, 22, 0), q), true);
  assert.equal(isQuiet(new Date(2026, 11, 6, 6, 59), q), true);
  assert.equal(isQuiet(new Date(2026, 11, 6, 7, 0), q), false);
  assert.equal(isQuiet(new Date(2026, 11, 6, 13, 0), { from: "12:00", to: "14:00" }), true);
});

test("notes: the weekly note counts the week ahead, and still never says nothing", () => {
  const tasks = [task("a"), task("b", { due_on: "2026-12-12" }), task("c", { due_on: "2026-12-13" }), task("d", { done_at: 1 })];
  assert.deepEqual(openThisWeek(tasks, today).map((t) => t.id).sort(), ["a", "b"]);
  assert.equal(weekLine([]), null);
  assert.equal(weekLine([{ title: "Sow pea shoots" }]), "One small thing this week: sow pea shoots.");
  const base = { tasks, notices: [] as Notice[], today, units: "C" as const, frostWarnings: true, lowTonight: null, weekly: true };
  assert.deepEqual(closedAppNote(base), { title: "This week in the field", body: "2 small things this week. No rush.", url: "/week" });
  assert.equal(closedAppNote({ ...base, tasks: [] }).body, "Nothing to do this week. The field is resting.");
  assert.equal(closedAppNote({ ...base, lowTonight: -1 }).title, "Frost tonight");
});
