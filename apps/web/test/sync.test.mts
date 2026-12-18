import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB, setMeta } from "../src/lib/data/db.ts";
import { create, live, update } from "../src/lib/data/repo.ts";
import type { Household, ListItem, New, Sensor, Space } from "@uchibatake/core/types";
import { canWrite, CLOCK_AHEAD, FIELD_FULL, fromRemote, NEEDS_UPDATE, RemoteError, toRemote, type PullCursor, type Remote, type RemoteRow, type Sharing } from "../src/lib/data/share.ts";
import { SyncEngine, waitingForFamilyKey } from "../src/lib/data/sync.ts";
import { newHouseholdKey, openRow, sealRow } from "../src/lib/family/keys.ts";
import { adoptKey, dropFamilyKey, familyKey, getPairing } from "../src/lib/family/pairing.ts";
import { space } from "./make.mts";

/** An in-memory share that behaves like the server: newest updated_at wins; pulls in server order. */
class FakeServer implements Remote {
  rows = new Map<string, RemoteRow>();
  private clock = 0;
  offline = false;
  /** Like the server (migration 20261212200000): refuses rows stamped more than 10 minutes after its time. */
  now: number | null = null;
  async push(_household: string, rows: Omit<RemoteRow, "server_updated_at">[]) {
    if (this.offline) throw new RemoteError("offline", "offline");
    if (this.now !== null && rows.some((r) => r.updated_at > this.now! + 600_000)) throw new RemoteError(`uchi_clock_ahead:${this.now}`, "clock", this.now);
    for (const r of rows) {
      const key = `${r.tbl}|${r.id}`;
      const prev = this.rows.get(key);
      if (prev && prev.updated_at >= r.updated_at) continue;
      this.rows.set(key, { ...r, server_updated_at: new Date(Date.UTC(2026, 0, 1) + ++this.clock * 1000).toISOString() });
    }
  }
  async pull(_household: string, after: PullCursor | null, limit: number) {
    if (this.offline) throw new RemoteError("offline", "offline");
    return [...this.rows.values()]
      .sort((a, b) => a.server_updated_at.localeCompare(b.server_updated_at) || a.id.localeCompare(b.id))
      .filter((r) => !after || r.server_updated_at > after.ts || (r.server_updated_at === after.ts && r.id > after.id))
      .slice(0, limit);
  }
}

let n = 0;
async function phone(server: FakeServer, role: Sharing["role"] = "owner") {
  const db = new FieldDB(`sync-${++n}`);
  const sharing: Sharing = { household: "h", role };
  await setMeta(db, "sharing", sharing);
  return { db, engine: new SyncEngine(db, server, async () => sharing) };
}

test("sync: one phone's new space reaches the other, and comes back clean", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  const b = await phone(server);
  await create(a.db.spaces, space("balc", { name: "Balcony" }) as unknown as New<Space>, "h");
  await a.engine.sync();
  await b.engine.sync();
  const got = await b.db.spaces.get("balc");
  assert.equal(got!.name, "Balcony");
  assert.equal(got!.dirty, 0);
  assert.equal((await a.db.spaces.get("balc"))!.dirty, 0, "pushed rows are marked clean");
  assert.equal(a.engine.getStatus().state, "idle");
});

test("sync: the newest edit wins, whichever phone syncs last", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  const b = await phone(server);
  await create(a.db.spaces, space("balc", { name: "Balcony" }) as unknown as New<Space>, "h");
  await a.engine.sync();
  await b.engine.sync();
  await update(a.db.spaces, "balc", { name: "Older name" });
  await new Promise((r) => setTimeout(r, 5));
  await update(b.db.spaces, "balc", { name: "Newer name" });
  await b.engine.sync();
  await a.engine.sync();
  await b.engine.sync();
  assert.equal((await a.db.spaces.get("balc"))!.name, "Newer name");
  assert.equal((await b.db.spaces.get("balc"))!.name, "Newer name");
});

test("sync: a deletion is shared, and the row stays as a tombstone", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  const b = await phone(server);
  await create(a.db.spaces, space("balc") as unknown as New<Space>, "h");
  await a.engine.sync();
  await b.engine.sync();
  await update(a.db.spaces, "balc", { deleted_at: Date.now() });
  await a.engine.sync();
  await b.engine.sync();
  assert.equal((await live(b.db.spaces)).length, 0);
  assert.ok((await b.db.spaces.get("balc"))!.deleted_at);
});

test("sync: a helper's phone keeps changes to spaces to itself, but shares the day's jobs", async () => {
  assert.equal(canWrite("helper", "spaces"), false);
  assert.equal(canWrite("helper", "tasks"), true);
  assert.equal(canWrite("editor", "spaces"), true);
  const server = new FakeServer();
  const helper = await phone(server, "helper");
  await create(helper.db.spaces, space("mine") as unknown as New<Space>, "h");
  await helper.engine.sync();
  assert.equal(server.rows.size, 0);
  assert.equal((await helper.db.spaces.get("mine"))!.dirty, 1, "kept, still waiting");
});

test("sync: a full shared field: what would grow it waits here, the rest goes, and the family's changes still come", async () => {
  /** Refuses any batch with a new row once it holds 2 rows (like the server's size limit). */
  class FullServer extends FakeServer {
    override async push(household: string, rows: Omit<RemoteRow, "server_updated_at">[]) {
      if (rows.some((r) => !this.rows.has(`${r.tbl}|${r.id}`)) && this.rows.size + rows.filter((r) => !this.rows.has(`${r.tbl}|${r.id}`)).length > 2) throw new RemoteError("uchi_field_full", "full");
      return super.push(household, rows);
    }
  }
  const server = new FullServer();
  const a = await phone(server);
  const b = await phone(server);
  await create(a.db.spaces, space("balc") as unknown as New<Space>, "h");
  await create(a.db.spaces, space("sill") as unknown as New<Space>, "h");
  await a.engine.sync();
  assert.equal(server.rows.size, 2);
  await update(a.db.spaces, "balc", { name: "The long balcony" });
  await create(a.db.spaces, space("roof") as unknown as New<Space>, "h");
  await b.engine.sync();
  await create(b.db.spaces, space("rack") as unknown as New<Space>, "h");
  await update(b.db.spaces, "sill", { name: "Kitchen sill" });
  await b.engine.sync();
  await a.engine.sync();
  assert.deepEqual(a.engine.getStatus(), { state: "idle", note: FIELD_FULL });
  assert.equal((await a.db.spaces.get("roof"))!.dirty, 1, "a new space waits on this phone");
  assert.equal((await a.db.spaces.get("balc"))!.dirty, 0, "an edit to one already shared still goes");
  assert.equal((await a.db.spaces.get("sill"))!.name, "Kitchen sill", "the family's changes still come");
});

test("sync: a pull doesn't write back what this phone just pushed", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  await create(a.db.spaces, space("balc") as unknown as New<Space>, "h");
  let puts = 0;
  const real = a.db.spaces.bulkPut.bind(a.db.spaces);
  a.db.spaces.bulkPut = ((...args: Parameters<typeof real>) => (puts++, real(...args))) as typeof real;
  await a.engine.sync();
  await a.engine.sync();
  assert.equal(puts, 0, "its own rows, read again, aren't rewritten");
  const b = await phone(server);
  await b.engine.sync();
  await update(b.db.spaces, "balc", { name: "The long balcony" });
  await b.engine.sync();
  await a.engine.sync();
  assert.equal(puts, 1, "a newer version from the family is written");
  assert.equal((await a.db.spaces.get("balc"))!.name, "The long balcony");
});

test("sync: offline is a calm note, and nothing is lost", async () => {
  const server = new FakeServer();
  server.offline = true;
  const a = await phone(server);
  await create(a.db.spaces, space("balc") as unknown as New<Space>, "h");
  await a.engine.sync();
  assert.deepEqual(a.engine.getStatus(), { state: "offline", note: "Offline. Changes will be shared when you're back online." });
  assert.equal((await a.db.spaces.get("balc"))!.dirty, 1);
  server.offline = false;
  await a.engine.sync();
  assert.equal(server.rows.size, 1);
});

test("sync: the street address never leaves the phone", () => {
  const h = { id: "h", household_id: "h", created_at: 0, updated_at: 5, deleted_at: null, dirty: 1, name: "Our field", place: "", address: "1 Long Street", area: null, climate: null, season_table: null, since: "2026-01-01", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null } as Household;
  const out = toRemote("households", h);
  assert.equal(out.data.address, null);
  assert.equal("dirty" in out.data, false);
  const back = fromRemote({ ...out, server_updated_at: "x" }, { ...h, address: "1 Long Street" } as unknown as Household) as unknown as Household & { address: string };
  assert.equal(back.address, "1 Long Street", "this phone keeps its own");
  assert.equal(back.dirty, 0);
});

test("sync: a sensor's home hub address never leaves the reading phone", () => {
  const s = { id: "sn", household_id: "h", created_at: 0, updated_at: 5, deleted_at: null, dirty: 1, space_id: "balc", kind: "air", via: "hub", spot: null, entities: { temp: "sensor.balcony" }, hub: "https://abc123.ui.nabu.casa", reader: "phone-a", offset_c: 0, removed_on: null } as Sensor;
  const out = toRemote("sensors", s);
  assert.equal("hub" in out.data, false, "the hub's address isn't sent");
  assert.equal(out.data.entities && (out.data.entities as Record<string, string>).temp, "sensor.balcony", "the rest of the sensor is");
  const mine = fromRemote({ ...out, server_updated_at: "x" }, s) as Sensor;
  assert.equal(mine.hub, "https://abc123.ui.nabu.casa", "the reading phone keeps its own");
  const theirs = fromRemote({ ...out, data: { ...out.data, hub: "https://old.example" }, server_updated_at: "x" }, undefined) as Sensor;
  assert.ok(theirs, "still a sensor");
  assert.equal("hub" in theirs, false, "an address left on the server by an older build doesn't arrive");
});

test("sync pace: the engine says how many rows moved, and when", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  await a.engine.sync();
  assert.equal(a.engine.moved, 0, "nothing to send or take in");
  assert.equal(a.engine.lastMovedAt, 0);
  await create(a.db.spaces, space("balc") as unknown as New<Space>, "h");
  const before = Date.now();
  await a.engine.sync();
  assert.ok(a.engine.moved >= 1);
  assert.ok(a.engine.lastMovedAt >= before);
  await a.engine.sync();
  assert.equal(a.engine.moved, 0, "quiet again");
});

test("sync pace: every minute while things change, backing off to 8 minutes while quiet", async () => {
  const { nextWait } = await import("../src/components/app/sharer.tsx");
  assert.deepEqual([0, 1, 2, 3, 4, 10].map((q) => nextWait(q) / 60_000), [1, 2, 4, 8, 8, 8]);
});

test("fromRemote: a shared row that isn't a whole row of its table is left out", () => {
  assert.equal(fromRemote({ tbl: "spaces", id: "s", data: { name: "No field" }, updated_at: 1, deleted: false, server_updated_at: "x" }, undefined), null);
  assert.equal(fromRemote({ tbl: "spaces", id: "s", data: { household_id: "h", name: "Balcony", deleted_at: null }, updated_at: 1, deleted: false, server_updated_at: "x" }, undefined), null, "a row, but not a whole space");
  assert.ok(fromRemote({ tbl: "spaces", id: "s", data: { ...space("s"), name: "Balcony" }, updated_at: 1, deleted: false, server_updated_at: "x" }, undefined));
});

test("sync: a row this build can't read waits, Settings says so, and a newer build reads the share again", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  await create(a.db.spaces, space("balc", { name: "Balcony" }) as unknown as New<Space>, "h");
  await a.engine.sync();
  // A newer build's phone adds a kind of space this build doesn't know.
  await server.push("h", [{ tbl: "spaces", id: "roof", data: { ...space("roof", { name: "Roof" }), type: "rooftop", household_id: "h" }, updated_at: Date.now(), deleted: false }]);
  const sharing: Sharing = { household: "h", role: "owner" };
  const b = new FieldDB(`sync-${++n}`);
  await setMeta(b, "sharing", sharing);
  const old = new SyncEngine(b, server, async () => sharing, undefined, { build: "build-1" });
  await old.sync();
  assert.ok(await b.spaces.get("balc"), "what it can read comes in");
  assert.equal(await b.spaces.get("roof"), undefined, "the rooftop waits");
  assert.equal(old.getStatus().note, NEEDS_UPDATE);
  await old.sync();
  assert.equal(old.getStatus().note, NEEDS_UPDATE, "still said on the next run");
  // The app updates: the share is read again from the start.
  const afters: (PullCursor | null)[] = [];
  const pull = server.pull.bind(server);
  server.pull = async (h, after, limit) => (afters.push(after), pull(h, after, limit));
  const updated = new SyncEngine(b, server, async () => sharing, undefined, { build: "build-2" });
  await updated.sync();
  assert.equal(afters[0], null, "from the start");
  // (This test's build still can't read a rooftop, so it says so again, for its own build.)
  assert.equal(updated.getStatus().note, NEEDS_UPDATE);
});

test("sync: a phone whose clock is ahead gets the server's time for its changes, and Settings says why", async () => {
  const server = new FakeServer();
  server.now = Date.now();
  const a = await phone(server);
  const b = await phone(server);
  const day = 24 * 3_600_000;
  // Made on a phone whose clock is a day ahead.
  const row = { ...space("balc", { name: "Balcony" }), household_id: "h", created_at: server.now + day, updated_at: server.now + day, dirty: 1 as const };
  await a.db.spaces.add(row);
  await a.engine.sync();
  assert.equal(a.engine.getStatus().state, "idle", "shared, not stuck");
  assert.equal(a.engine.getStatus().note, CLOCK_AHEAD);
  const mine = (await a.db.spaces.get("balc"))!;
  assert.equal(mine.updated_at, server.now, "the server's time");
  assert.equal(mine.dirty, 0);
  // Another phone's later edit (by real time) now wins, as it should.
  await b.engine.sync();
  await update(b.db.spaces, "balc", { name: "The long balcony" });
  await b.engine.sync();
  await a.engine.sync();
  assert.equal((await a.db.spaces.get("balc"))!.name, "The long balcony");
});

test("sync: a field bigger than one run's limit arrives whole in one sync, both ways", async () => {
  const server = new FakeServer();
  const limits = { pushBatch: 3, pullPage: 4, maxRounds: 2 };
  const sharing: Sharing = { household: "h", role: "owner" };
  const a = new FieldDB(`sync-${++n}`);
  await setMeta(a, "sharing", sharing);
  for (let i = 0; i < 25; i++) await create(a.spaces, space(`s${String(i).padStart(2, "0")}`) as unknown as New<Space>, "h");
  await new SyncEngine(a, server, async () => sharing, undefined, { limits }).sync();
  assert.equal(server.rows.size, 25, "every row sent, though one run sends at most 6 a table");
  assert.equal(await a.spaces.where("dirty").equals(1).count(), 0);
  const b = new FieldDB(`sync-${++n}`);
  await setMeta(b, "sharing", sharing);
  await new SyncEngine(b, server, async () => sharing, undefined, { limits }).sync();
  assert.equal((await live(b.spaces)).length, 25, "every row taken in, though one run takes at most 8");
});

test("sync at scale: a 2,000-row field goes and comes in whole pages, and a quiet sync writes nothing", async () => {
  // Counts calls and writes, not time, so it can't be flaky: a slip to a call per row, or rewriting
  // every row on each sync, fails here long before a family's phone feels it.
  const server = new FakeServer();
  let pushes = 0;
  let pulls = 0;
  const push = server.push.bind(server);
  const pull = server.pull.bind(server);
  server.push = (h, rows) => (pushes++, push(h, rows));
  server.pull = (h, after, limit) => (pulls++, pull(h, after, limit));
  const ROWS = 2_000;
  const a = await phone(server);
  await a.db.spaces.bulkAdd(Array.from({ length: ROWS }, (_, i) => space(`s${String(i).padStart(4, "0")}`, { updated_at: 1_700_000_000_000 + i, dirty: 1 })));
  await a.engine.sync();
  assert.equal(server.rows.size, ROWS);
  assert.ok(pushes <= Math.ceil(ROWS / 200), `sent in batches of 200: ${pushes} pushes`);

  const b = await phone(server);
  pulls = 0;
  await b.engine.sync();
  assert.equal((await live(b.db.spaces)).length, ROWS);
  // Two calls more than the pages: after the last full page, one more finds nothing after it; and the
  // run looks once more after sending its own changes.
  assert.ok(pulls <= Math.ceil(ROWS / 500) + 2, `taken in pages of 500: ${pulls} pulls`);

  let puts = 0;
  const bulkPut = b.db.spaces.bulkPut.bind(b.db.spaces);
  b.db.spaces.bulkPut = ((...args: Parameters<typeof bulkPut>) => (puts++, bulkPut(...args))) as typeof bulkPut;
  pulls = 0;
  pushes = 0;
  await b.engine.sync();
  assert.equal(puts, 0, "nothing new: nothing written");
  assert.equal(pushes, 0, "nothing to send");
  assert.ok(pulls <= 1, `one look for news: ${pulls} pulls`);
});

test("sync: a failing share never chains runs", async () => {
  const server = new FakeServer();
  const a = await phone(server);
  let pulls = 0;
  server.pull = async () => {
    pulls++;
    throw new RemoteError("offline", "offline");
  };
  await a.engine.sync();
  assert.equal(pulls, 1);
  assert.equal(a.engine.getStatus().state, "offline");
});

/** A phone that holds the family's household key (or not yet: set `key` later). */
async function keyed(server: FakeServer, key: string | undefined) {
  const db = new FieldDB(`sync-${++n}`);
  const sharing: Sharing = { household: "h", role: "owner" };
  await setMeta(db, "sharing", sharing);
  const ph = { db, key, engine: null as unknown as SyncEngine };
  ph.engine = new SyncEngine(db, server, async () => sharing, undefined, { key: async () => ph.key });
  return ph;
}

const item = (name: string): New<ListItem> =>
  ({ kind: "item", name, qty: null, crop_id: null, added_by: null, added_on: "2026-12-18", bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null }) as New<ListItem>;

test("kitchen list: it reaches the server sealed, and a phone with the family's key reads it", async () => {
  const server = new FakeServer();
  const key = newHouseholdKey();
  const a = await keyed(server, key);
  const b = await keyed(server, key);
  await create(a.db.list_items, item("Oat milk"), "h");
  await a.engine.sync();
  const kept = [...server.rows.values()].find((r) => r.tbl === "list_items")!;
  assert.deepEqual(Object.keys(kept.data), ["sealed"], "the server keeps only the sealed copy");
  assert.ok(!JSON.stringify(kept).includes("Oat milk"), "what we buy isn't readable there");
  await b.engine.sync();
  assert.equal((await live(b.db.list_items))[0]?.name, "Oat milk");
});

test("kitchen list: without the key a phone holds it, keeps its own here, and reads it all once the key comes", async () => {
  const server = new FakeServer();
  const key = newHouseholdKey();
  const a = await keyed(server, key);
  const b = await keyed(server, undefined);
  await create(a.db.list_items, item("Rice"), "h");
  await create(a.db.spaces, space("balc") as unknown as New<Space>, "h");
  await a.engine.sync();
  await create(b.db.list_items, item("Eggs"), "h");
  await b.engine.sync();
  assert.equal((await live(b.db.spaces)).length, 1, "the rest of the field still comes");
  assert.deepEqual((await live(b.db.list_items)).map((i) => i.name), ["Eggs"], "the family's list waits for the key");
  assert.equal([...server.rows.values()].filter((r) => r.tbl === "list_items").length, 1, "its own list stays on this phone");
  assert.equal(await waitingForFamilyKey(b.db), true, "so this phone mustn't make a key of its own");

  b.key = key;
  await b.engine.sync();
  assert.deepEqual((await live(b.db.list_items)).map((i) => i.name).sort(), ["Eggs", "Rice"], "read again from the start");
  await a.engine.sync();
  assert.deepEqual((await live(a.db.list_items)).map((i) => i.name).sort(), ["Eggs", "Rice"]);
});

test("kitchen list: a phone that hasn't read the whole share yet doesn't know there's no key, so it waits", async () => {
  const server = new FakeServer();
  const a = await keyed(server, undefined);
  for (const id of ["s1", "s2", "s3", "s4", "s5"]) await create(a.db.spaces, space(id) as unknown as New<Space>, "h");
  await a.engine.sync();
  const db = new FieldDB(`sync-${++n}`);
  const sharing: Sharing = { household: "h", role: "editor" };
  await setMeta(db, "sharing", sharing);
  // A big field arriving: one sync() stops at its limits before the end.
  await new SyncEngine(db, server, async () => sharing, undefined, { limits: { pullPage: 3, maxRounds: 1, maxRuns: 1 } }).sync();
  assert.equal((await live(db.spaces)).length, 3, "stopped part way");
  assert.equal(await waitingForFamilyKey(db), true, "so it mustn't make a key yet");
  await new SyncEngine(db, server, async () => sharing).sync();
  assert.equal((await live(db.spaces)).length, 5);
  assert.equal(await waitingForFamilyKey(db), false, "read through, and no family key anywhere");
});

test("kitchen list: a sealed row opens only as the row and version it was sealed for, with its key", async () => {
  const key = newHouseholdKey();
  const sealed = await sealRow(key, "h:list_items:li1:5:0", { name: "Leeks" });
  assert.deepEqual(await openRow(key, "h:list_items:li1:5:0", sealed), { name: "Leeks" });
  assert.equal(await openRow(key, "h:list_items:li2:5:0", sealed), null, "moved to another row: refused");
  assert.equal(await openRow(key, "h:list_items:li1:9:0", sealed), null, "an old copy sent again as newer: refused");
  assert.equal(await openRow(newHouseholdKey(), "h:list_items:li1:5:0", sealed), null, "another family's key: refused");
  assert.equal(await openRow(key, "h:list_items:li1:5:0", "not-sealed"), null);

  const server = new FakeServer();
  const a = await keyed(server, key);
  await create(a.db.list_items, item("Leeks"), "h");
  await a.engine.sync();
  const kept = [...server.rows.values()].find((r) => r.tbl === "list_items")!;
  server.rows.set(`list_items|${kept.id}`, { ...kept, updated_at: kept.updated_at + 1000, server_updated_at: "2027-01-01T00:00:00.000Z" });
  const b = await keyed(server, key);
  await b.engine.sync();
  assert.equal((await live(b.db.list_items)).length, 0, "a copy re-stamped by the server isn't taken in");
});

test("kitchen list: the family's key is made once; a second phone finds its mark and asks for it", async () => {
  const server = new FakeServer();
  const a = await keyed(server, undefined);
  const c = await keyed(server, undefined);
  await a.db.households.put({ id: "h" } as unknown as Household);
  await c.db.households.put({ id: "h" } as unknown as Household);
  a.key = (await familyKey(a.db))!;
  assert.ok(a.key, "the first phone makes the family's key");
  await a.engine.sync();
  assert.equal((await live(a.db.list_items)).length, 0, "its mark is never on the list");
  await c.engine.sync();
  assert.equal(await familyKey(c.db), null, "the other phone doesn't make a second one");
});

test("kitchen list: two phones that made a key at once end with one, and nothing on the list is lost", async () => {
  const server = new FakeServer();
  const phoneWithPairing = async () => {
    const db = new FieldDB(`sync-${++n}`);
    const sharing: Sharing = { household: "h", role: "owner" };
    await setMeta(db, "sharing", sharing);
    await db.households.put({ id: "h" } as unknown as Household);
    const engine = new SyncEngine(db, server, async () => sharing, undefined, {
      key: async () => (await getPairing(db))?.key,
      onKeyClash: () => dropFamilyKey(db),
    });
    return { db, engine };
  };
  const a = await phoneWithPairing();
  const b = await phoneWithPairing();
  // Neither has seen the other's mark: each makes a key, and adds to the list.
  await familyKey(a.db);
  await familyKey(b.db);
  await create(a.db.list_items, item("Rice"), "h");
  await create(b.db.list_items, item("Eggs"), "h");
  await a.engine.sync();
  await b.engine.sync();
  await a.engine.sync();
  const keys = [await getPairing(a.db), await getPairing(b.db)];
  assert.equal(keys.filter(Boolean).length, 1, "one phone keeps its key; the other lets its own go");
  const [kept, lost] = keys[0] ? [a, b] : [b, a];
  assert.equal(await familyKey(lost.db), null, "and doesn't make another");

  // Shown the family's key, its list goes again, and every phone reads all of it.
  await adoptKey(lost.db, "h", (await getPairing(kept.db))!.key);
  await lost.engine.sync();
  await kept.engine.sync();
  for (const p of [kept, lost]) assert.deepEqual((await live(p.db.list_items)).map((i) => i.name).sort(), ["Eggs", "Rice"]);
});
