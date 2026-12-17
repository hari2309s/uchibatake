import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { create, live, update } from "../src/lib/data/repo.ts";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { makeFieldFile, openFieldFile } from "../src/lib/family/file.ts";
import { ensurePairing, rememberPending } from "../src/lib/family/pairing.ts";
import type { Household, New, Space } from "@uchibatake/core/types";

/*
 * Two phones syncing face to face (FamilySync), over an in-memory stand-in for WebRTC: the
 * connection notes name the other phone, and the data channel hands each message to the other
 * side a moment later, in order, as a real one does.
 */
class FakeChannel {
  readyState = "connecting";
  bufferedAmount = 0;
  binaryType = "arraybuffer";
  bufferedAmountLowThreshold = 0;
  peer: FakeChannel | null = null;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  send(data: string | Uint8Array) {
    const to = this.peer!;
    const copy = typeof data === "string" ? data : data.slice().buffer;
    setTimeout(() => to.readyState === "open" && to.onmessage?.({ data: copy }), 0);
  }
  open() {
    this.readyState = "open";
    this.onopen?.();
  }
  close() {
    if (this.readyState === "closed") return;
    this.readyState = "closed";
    setTimeout(() => this.onclose?.(), 0);
    this.peer?.close();
  }
  addEventListener() {}
}
const phones = new Map<string, FakePeer>();
class FakePeer {
  id = crypto.randomUUID();
  connectionState = "new";
  iceGatheringState = "complete";
  localDescription: (RTCSessionDescriptionInit & { toJSON: () => RTCSessionDescriptionInit }) | null = null;
  channel: FakeChannel | null = null;
  ondatachannel: ((e: { channel: FakeChannel }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  constructor() {
    phones.set(this.id, this);
  }
  createDataChannel() {
    return (this.channel = new FakeChannel());
  }
  async createOffer() {
    return { type: "offer" as const, sdp: this.id };
  }
  async createAnswer() {
    return { type: "answer" as const, sdp: this.id };
  }
  async setLocalDescription(d: RTCSessionDescriptionInit) {
    this.localDescription = { ...d, toJSON: () => ({ type: d.type, sdp: d.sdp }) };
  }
  async setRemoteDescription(d: RTCSessionDescriptionInit) {
    // The first phone reads the reply: the two connect.
    if (d.type !== "answer") return;
    const other = phones.get(d.sdp!)!;
    const a = this.channel!;
    const b = new FakeChannel();
    a.peer = b;
    b.peer = a;
    other.ondatachannel?.({ channel: b });
    setTimeout(() => {
      a.open();
      b.open();
    }, 0);
  }
  addEventListener() {}
  close() {}
}
(globalThis as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = FakePeer;

let n = 0;
async function twoPhones() {
  const sams = new FieldDB(`live-sam-${++n}`);
  await seedDemo(sams, new Date(2026, 10, 23, 9, 0));
  const pairing = await ensurePairing(sams);
  // Rosie's phone starts as a guest's empty field, scans the pairing code, then opens the field file.
  const rosies = new FieldDB(`live-rosie-${n}`);
  const guest = `guest-${n}`;
  await create(rosies.households, { id: guest, name: "Our field", place: "", address: null, area: null, climate: null, season_table: null, since: "2026-12-07", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null } as unknown as New<Household>, guest);
  await rememberPending(rosies, pairing);
  const r = await openFieldFile(rosies, await makeFieldFile(sams, { photos: false }));
  assert.equal(r.ok, true, "Rosie's phone holds the field");
  return { sams, rosies, pairing };
}

/** One face-to-face sync, start to end: both phones' last word. */
async function sync(a: FieldDB, b: FieldDB, pairing: { field: string; key: string }, theirs = pairing) {
  const { FamilySync } = await import("../src/lib/family/live.ts");
  const ends: Promise<string>[] = [];
  const make = (db: FieldDB, name: string, p = pairing) => {
    let end!: (s: string) => void;
    ends.push(new Promise<string>((r) => (end = r)));
    return new FamilySync(db, p, { photos: false, name, join: false }, (p) => (p.stage === "done" || p.stage === "failed") && end(p.stage === "failed" ? `failed:${p.problem}` : "done"));
  };
  const first = make(a, "Sam's phone");
  const second = make(b, "Rosie's phone", theirs);
  const reply = await second.answer(await first.offer());
  assert.ok(reply, "the first phone's note reads as one");
  assert.equal(await first.accept(reply!), true);
  const result = await Promise.all(ends);
  first.close();
  second.close();
  return result;
}

test("family face to face: each phone's changes reach the other, and a street address stays put", async () => {
  const { sams, rosies, pairing } = await twoPhones();
  const balcony = (await live(sams.spaces))[0];
  await update(rosies.spaces, balcony.id, { name: "The long balcony" });
  await create(sams.spaces, { id: "sill", name: "Kitchen windowsill", type: "windowsill", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, sort: 9 } as New<Space>, pairing.field);
  await update(sams.households, pairing.field, { address: "Sam's street 1" });
  assert.deepEqual(await sync(sams, rosies, pairing), ["done", "done"]);
  assert.equal((await sams.spaces.get(balcony.id))!.name, "The long balcony", "Rosie's edit reached Sam");
  assert.ok(await rosies.spaces.get("sill"), "Sam's new space reached Rosie");
  assert.notEqual((await rosies.households.get(pairing.field))!.address, "Sam's street 1", "the address never travels");
  // A second sync has nothing new: both stay as they are.
  assert.deepEqual(await sync(sams, rosies, pairing), ["done", "done"]);
  assert.equal((await live(rosies.spaces)).length, (await live(sams.spaces)).length);
});

test("family face to face: a phone from another family is turned away, and nothing changes", async () => {
  const { sams, pairing } = await twoPhones();
  const other = await twoPhones();
  const before = (await live(other.rosies.spaces)).length;
  await create(sams.spaces, { id: "secret", name: "Not theirs", type: "balcony", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, sort: 9 } as New<Space>, pairing.field);
  // The other family's phone comes with its own field and key.
  const ends = await sync(sams, other.rosies, pairing, other.pairing);
  assert.ok(ends.some((e) => e.startsWith("failed")), `turned away: ${ends.join(", ")}`);
  assert.equal(await other.rosies.spaces.get("secret"), undefined);
  assert.equal((await live(other.rosies.spaces)).length, before);
});

test("family face to face: the right field with the wrong key can't prove itself, and gets nothing", async () => {
  const { sams, rosies, pairing } = await twoPhones();
  const stranger = await twoPhones();
  await create(sams.spaces, { id: "secret", name: "Not theirs", type: "balcony", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, sort: 9 } as New<Space>, pairing.field);
  const ends = await sync(sams, rosies, pairing, { field: pairing.field, key: stranger.pairing.key });
  assert.ok(ends.some((e) => e.startsWith("failed")), `turned away: ${ends.join(", ")}`);
  assert.equal(await rosies.spaces.get("secret"), undefined);
});
