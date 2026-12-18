import { assert, test } from "./t.mts";
import { decide, isRow, isSealed, isSharedTable, mergeRows, shared, SHARED_TABLES, type SharedTable } from "../src/merge.ts";
import type { Row } from "../src/types.ts";

type R = Row & Record<string, unknown>;
const row = (id: string, updated_at: number, over: Record<string, unknown> = {}): R => ({ id, household_id: "h", created_at: 0, updated_at, deleted_at: null, dirty: 0, name: id, ...over });

/** A phone's table, and merging rows into it as an app would (look up its versions, write what's taken). */
class Phone {
  rows = new Map<string, R>();
  constructor(readonly t: SharedTable = "spaces") {}
  merge(incoming: R[], dirty: 0 | 1 = 0) {
    const r = mergeRows(this.t, incoming.map((x) => this.rows.get(x.id)), incoming, { dirty });
    for (const x of r.put) this.rows.set(x.id, x);
    return r;
  }
  state() {
    return [...this.rows.values()].map((x) => shared(this.t, x)).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  }
}

test("merge: the newer version wins, the older stays, the same counts as same, a new row is taken", () => {
  const p = new Phone();
  p.rows.set("a", row("a", 10, { name: "Balcony" }));
  p.rows.set("b", row("b", 10, { name: "Sill" }));
  p.rows.set("c", row("c", 10, { name: "Rack" }));
  const r = p.merge([row("a", 11, { name: "Back balcony" }), row("b", 9, { name: "old" }), row("c", 10, { name: "Rack" }), row("d", 1, { name: "Garden" })]);
  assert.deepEqual([r.taken, r.kept, r.same], [2, 1, 1]);
  assert.equal(p.rows.get("a")!.name, "Back balcony");
  assert.equal(p.rows.get("b")!.name, "Sill");
  assert.equal(p.rows.get("d")!.name, "Garden");
});

test("merge: a deletion spreads like an edit; a later edit beats an earlier deletion", () => {
  const p = new Phone();
  p.rows.set("a", row("a", 10));
  p.merge([row("a", 12, { deleted_at: 12 })]);
  assert.equal(p.rows.get("a")!.deleted_at, 12);
  const q = new Phone();
  q.rows.set("a", row("a", 15, { name: "renamed after" }));
  q.merge([row("a", 12, { deleted_at: 12 })]);
  assert.equal(q.rows.get("a")!.deleted_at, null);
});

test("merge: twice is the same as once", () => {
  const p = new Phone();
  const incoming = [row("a", 5), row("b", 6, { deleted_at: 6 })];
  assert.equal(p.merge(incoming).taken, 2);
  const again = p.merge(incoming);
  assert.deepEqual([again.taken, again.same], [0, 2]);
});

test("merge: a tie (same millisecond, different content) is settled the same way on every phone", () => {
  const x = row("a", 10, { name: "Balcony" });
  const y = row("a", 10, { name: "Back balcony" });
  assert.notEqual(decide("spaces", x, y), decide("spaces", y, x));
  assert.equal(decide("spaces", x, { ...x }), "same");
  const p = new Phone();
  const q = new Phone();
  p.rows.set("a", x);
  q.rows.set("a", y);
  p.merge([y]);
  q.merge([x]);
  assert.deepEqual(p.state(), q.state());
});

test("merge: this phone's own fields stay: the street address, the index field, and whether to push", () => {
  const h = new Phone("households");
  h.rows.set("h", row("h", 1, { address: "1 Long Street", place: "De Pijp" }));
  h.merge([row("h", 2, { address: "elsewhere", place: "Oud-West" })], 1);
  assert.equal(h.rows.get("h")!.address, "1 Long Street");
  assert.equal(h.rows.get("h")!.place, "Oud-West");
  assert.equal(h.rows.get("h")!.dirty, 1, "an account phone shares it on");
  const fresh = new Phone("households");
  fresh.merge([row("h", 2, { address: "should not arrive" })]);
  assert.equal("address" in fresh.rows.get("h")!, false, "an address never arrives from another phone");
  const tasks = new Phone("tasks");
  tasks.rows.set("t", row("t", 1, { open_due: "2026-12-07" }));
  tasks.merge([row("t", 2, { open_due: "1999-01-01" })]);
  assert.equal(tasks.rows.get("t")!.open_due, "2026-12-07", "this phone's database works it out");
  assert.equal(decide("households", row("h", 3, { address: "A" }), row("h", 3, { address: "B" })), "same", "local-only fields don't count as a difference");
  assert.equal(shared("sensors", row("sn", 1, { hub: "https://abc123.ui.nabu.casa" })).hub, undefined, "a sensor's hub address stays on its phone");
});

test("merge: a file carrying a row twice takes the newest", () => {
  const p = new Phone();
  const r = p.merge([row("a", 3, { name: "three" }), row("a", 7, { name: "seven" }), row("a", 5, { name: "five" })]);
  assert.equal(r.taken, 1);
  assert.equal(p.rows.get("a")!.name, "seven");
});

test("merge: three phones editing and deleting at random end up with the same field, whatever the order", () => {
  let seed = 7;
  const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
  for (let round = 0; round < 200; round++) {
    const phones = [new Phone(), new Phone(), new Phone()];
    // Each phone edits or deletes a few of the same rows, sometimes in the same millisecond.
    for (const p of phones)
      for (let k = 0; k < 6; k++) {
        const id = `r${rand(5)}`;
        const at = 100 + rand(4);
        p.rows.set(id, row(id, at, { name: `n${rand(3)}`, deleted_at: rand(4) === 0 ? at : null }));
      }
    const all = phones.map((p) => [...p.rows.values()].map((x) => ({ ...x })));
    // Each phone merges the others' rows in its own order.
    for (const [i, p] of phones.entries()) {
      const others = [0, 1, 2].filter((j) => j !== i);
      if (rand(2)) others.reverse();
      for (const j of others) p.merge(all[j]);
    }
    assert.deepEqual(phones[1].state(), phones[0].state(), `round ${round}`);
    assert.deepEqual(phones[2].state(), phones[0].state(), `round ${round}`);
  }
});

test("merge: the shared tables are the field's, never photos", () => {
  assert.equal(SHARED_TABLES.length, 16);
  assert.equal(isSharedTable("photos"), false);
  assert.equal(isSharedTable("sensor_hours"), true);
  assert.equal(isSharedTable("water_checks"), true);
  assert.equal(isSharedTable("list_items"), true);
});

test("merge: only the kitchen list is sealed for the server", () => {
  assert.deepEqual(SHARED_TABLES.filter(isSealed), ["list_items"]);
});

test("isRow: a row has an id, its field and its times; anything else from outside is left out", () => {
  const ok = { id: "a", household_id: "h", updated_at: 1, deleted_at: null };
  assert.equal(isRow(ok), true);
  assert.equal(isRow({ ...ok, deleted_at: 5 }), true);
  assert.equal(isRow({ ...ok, deleted_at: undefined }), true);
  for (const bad of [null, "row", [ok], { ...ok, id: "" }, { ...ok, id: 3 }, { ...ok, id: "x".repeat(201) }, { ...ok, household_id: undefined }, { ...ok, updated_at: "1" }, { ...ok, updated_at: Infinity }, { ...ok, deleted_at: "yes" }])
    assert.equal(isRow(bad), false, JSON.stringify(bad));
});

test("clock guard: a stamp far ahead of this phone's clock counts as now, from either phone", () => {
  const now = 1_000_000_000;
  const ahead = now + 60 * 60_000; // an hour ahead
  // The other phone's clock is ahead: its edit is taken, restamped to now, so a later edit here can win.
  let r = mergeRows("spaces", [row("a", now - 1000, { name: "mine" })], [row("a", ahead, { name: "theirs" })], { dirty: 1, now });
  assert.equal(r.put[0].updated_at, now);
  assert.equal(r.put[0].name, "theirs");
  // This phone's own row stamped ahead doesn't hold off a real, newer edit from the other phone.
  r = mergeRows("spaces", [row("b", ahead, { name: "mine" })], [row("b", now - 1000, { name: "theirs" })], { dirty: 1, now });
  assert.equal(r.taken, 0, "older than now: still kept");
  r = mergeRows("spaces", [row("b", ahead, { name: "mine" })], [row("b", now + 1000, { name: "theirs" })], { dirty: 1, now });
  assert.equal(r.put[0]?.name, "theirs", "newer than now: taken, though the local stamp was ahead");
  // Within 10 minutes: stamps are left as they are.
  r = mergeRows("spaces", [undefined], [row("c", now + 5 * 60_000)], { dirty: 1, now });
  assert.equal(r.put[0].updated_at, now + 5 * 60_000);
});
