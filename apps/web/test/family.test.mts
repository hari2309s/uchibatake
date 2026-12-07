import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { create, live, update } from "../src/lib/data/repo.ts";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { checkProof, lock, newNonce, prove, unlock } from "../src/lib/family/keys.ts";
import { makeFieldFile, openFieldFile } from "../src/lib/family/file.ts";
import { checkJoin, ensurePairing, getPairing, getPending, pairCode, readCode, rememberPending, renewPairing, syncCode, type Code } from "../src/lib/family/pairing.ts";
import { unzip } from "../src/lib/unzip.ts";
import type { Household, New, Space } from "@uchibatake/core/types";

let n = 0;
async function demo() {
  const db = new FieldDB(`family-demo-${++n}`);
  await seedDemo(db, new Date(2026, 10, 23, 9, 0));
  return db;
}
async function newPhone() {
  const id = `guest-${++n}`;
  const db = new FieldDB(`family-new-${n}`);
  await create(db.households, { id, name: "Our field", place: "", address: null, area: null, climate: null, season_table: null, since: "2026-12-07", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null } as unknown as New<Household>, id);
  return db;
}
const asPair = (c: Code | null) => c as Extract<Code, { kind: "pair" }>;
/** What the pairing screen does with a scanned pairing code: check, then keep the key (the field waits). */
async function scanPairing(db: FieldDB, code: string) {
  const c = asPair(readCode(code));
  const ok = await checkJoin(db, c.field);
  if (ok.ok && ok.join) await rememberPending(db, { field: c.field, key: c.key });
  return ok;
}

test("keys: what's locked opens only with the same household key", async () => {
  const a = "A".repeat(43);
  const bytes = new TextEncoder().encode("the field");
  const locked = await lock(a, bytes);
  assert.deepEqual(await unlock(a, locked), bytes);
  assert.equal(await unlock("B".repeat(43), locked), null);
  locked[20] ^= 1;
  assert.equal(await unlock(a, locked), null, "a changed file doesn't open");
});

test("keys: a proof holds for this key, field, challenge and side only (it can't be bounced back)", async () => {
  const a = "A".repeat(43);
  const nonce = newNonce();
  const proof = await prove(a, "field-1", nonce, "answer");
  assert.equal(await checkProof(a, "field-1", nonce, proof, "answer"), true);
  assert.equal(await checkProof("B".repeat(43), "field-1", nonce, proof, "answer"), false);
  assert.equal(await checkProof(a, "field-2", nonce, proof, "answer"), false, "for this field only");
  assert.equal(await checkProof(a, "field-1", newNonce(), proof, "answer"), false, "for this challenge only");
  assert.equal(await checkProof(a, "field-1", nonce, proof, "offer"), false, "made by the other side: our own signature sent back doesn't pass");
});

test("pairing: scanning the code keeps the key and changes nothing else; the field file then brings the field", async () => {
  const sams = await demo();
  const p = await ensurePairing(sams);
  assert.deepEqual(await ensurePairing(sams), p, "the same pairing until it's renewed");
  const rosies = await newPhone();
  const before = (await live(rosies.households))[0].id;
  assert.deepEqual(await scanPairing(rosies, pairCode(p, "note")), { ok: true, join: true });
  assert.equal((await live(rosies.households))[0].id, before, "nothing of this phone's field changed yet");
  assert.equal(await getPairing(rosies), undefined, "not its pairing until the field arrives");
  assert.deepEqual(await getPending(rosies), p);
  const r = await openFieldFile(rosies, await makeFieldFile(sams, { photos: false }));
  assert.equal(r.ok, true);
  assert.equal((r as { kind: string }).kind, "adopted");
  assert.equal((await live(rosies.households))[0].id, p.field, "now it holds the family's field");
  assert.equal((await live(rosies.spaces)).length, (await live(sams.spaces)).length);
  assert.deepEqual(await getPairing(rosies), p, "now it is");
  assert.equal(await getPending(rosies), undefined);
});

test("pairing: routine catch-ups show a code without the key", async () => {
  const p = await ensurePairing(await demo());
  const sync = readCode(syncCode(p, "note"));
  assert.equal(sync?.kind, "sync");
  assert.equal("key" in sync!, false);
  assert.ok(!syncCode(p, "note").includes(p.key));
});

test("field file: a deletion travels; opening the same file twice changes nothing", async () => {
  const sams = await demo();
  const p = await ensurePairing(sams);
  const rosies = await newPhone();
  await scanPairing(rosies, pairCode(p, "note"));
  await openFieldFile(rosies, await makeFieldFile(sams, { photos: false }));
  const gone = (await live(sams.spaces))[0];
  await update(sams.spaces, gone.id, { deleted_at: Date.now() });
  const file = await makeFieldFile(sams, { photos: false });
  const first = await openFieldFile(rosies, file);
  assert.equal((first as { changes: number }).changes, 1);
  assert.equal((await live(rosies.spaces)).some((s) => s.id === gone.id), false);
  assert.deepEqual(await openFieldFile(rosies, file), { ok: true, kind: "merged", changes: 0, photos: 0 });
});

test("field file: another family can't open it; a new pairing code locks out the old key", async () => {
  const sams = await demo();
  const p = await ensurePairing(sams);
  const stranger = await newPhone();
  await rememberPending(stranger, { field: p.field, key: "C".repeat(43) });
  assert.deepEqual(await openFieldFile(stranger, await makeFieldFile(sams, { photos: false })), { ok: false, problem: "wrong-family" });
  const rosies = await newPhone();
  await scanPairing(rosies, pairCode(p, "note"));
  await renewPairing(sams);
  assert.deepEqual(await openFieldFile(rosies, await makeFieldFile(sams, { photos: false })), { ok: false, problem: "wrong-family" }, "after a new code, until it scans again");
  assert.deepEqual(await openFieldFile(rosies, new Blob(["a photo"])), { ok: false, problem: "not-a-family-file" });
  assert.deepEqual(await openFieldFile(await newPhone(), await makeFieldFile(sams, { photos: false })), { ok: false, problem: "not-paired" });
});

test("pairing: a phone that already grows its own field can't join another, and nothing is kept", async () => {
  const sams = await demo();
  const p = await ensurePairing(sams);
  const mine = await newPhone();
  await create(mine.spaces, { name: "My sill", type: "windowsill", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, sort: 0 } as unknown as New<Space>, (await live(mine.households))[0].id);
  assert.deepEqual(await scanPairing(mine, pairCode(p, "note")), { ok: false, problem: "has-field" });
  assert.equal(await getPairing(mine), undefined);
  assert.equal(await getPending(mine), undefined);
});

test("pairing: a phone with only a sensor's readings isn't empty, so it isn't given up", async () => {
  const p = await ensurePairing(await demo());
  const phone = await newPhone();
  const h = (await live(phone.households))[0].id;
  await create(phone.sensors, { space_id: "s", kind: "air", via: "bluetooth", spot: null, entities: {}, hub: null, reader: "me", offset_c: 0, removed_on: null } as never, h);
  assert.deepEqual(await scanPairing(phone, pairCode(p, "note")), { ok: false, problem: "has-field" });
});

test("field file: this phone's street address never goes in it", async () => {
  const sams = await demo();
  const h = (await live(sams.households))[0];
  await update(sams.households, h.id, { address: "Ferdinand Bolstraat 1" } as never);
  const p = await ensurePairing(sams);
  const file = new Uint8Array(await (await makeFieldFile(sams, { photos: false })).arrayBuffer());
  const zip = await unlock(p.key, file.subarray(8));
  const json = new TextDecoder().decode((await unzip(new Blob([zip as BlobPart])))!.get("field.json"));
  assert.ok(!json.includes("Ferdinand"), "the address stays on this phone");
  assert.ok(!json.includes('"dirty"'), "nor this phone's bookkeeping");
});
