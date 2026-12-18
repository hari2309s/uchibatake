import { assert, test } from "./t.mts";
import { fromB64url, toB64url } from "../src/base64url.ts";
import { readCode, writeCode } from "../src/pair-codes.ts";
import { mergeRows, shared } from "../src/merge.ts";
import { fingerprint, haves, toSend } from "../src/sync-plan.ts";
import type { Row } from "../src/types.ts";

test("base64url: round trips any bytes, and refuses what isn't", () => {
  for (const n of [0, 1, 2, 3, 4, 31, 32, 33, 255]) {
    const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
    assert.deepEqual(fromB64url(toB64url(b)), b, `${n} bytes`);
  }
  assert.equal(toB64url(Uint8Array.from([251, 255])), "-_8");
  assert.equal(fromB64url("a"), null);
  assert.equal(fromB64url("ab+c"), null);
});

const key = toB64url(new Uint8Array(32).fill(7));

test("codes: pairing, sync and reply read back, from a scan or a paste with breaks", () => {
  const pair = writeCode({ kind: "pair", field: "f-1", key, name: "Rosie's phone", note: "abc" });
  assert.match(pair, /^UCHI-PAIR1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(readCode(pair.match(/.{1,30}/g)!.join("\n ")), { kind: "pair", field: "f-1", key, name: "Rosie's phone", note: "abc" });
  assert.deepEqual(readCode(writeCode({ kind: "sync", field: "f-1", name: "Sam's phone", note: "x" })), { kind: "sync", field: "f-1", name: "Sam's phone", note: "x" });
  assert.deepEqual(readCode(`copied: ${writeCode({ kind: "reply", name: "Ida's phone", note: "y" })}`), { kind: "reply", name: "Ida's phone", note: "y" });
  // The family's key for a shared field: no connection note needed.
  assert.deepEqual(readCode(writeCode({ kind: "key", field: "f-1", key, name: "Sam's phone" })), { kind: "key", field: "f-1", key, name: "Sam's phone" });
  assert.equal(readCode(writeCode({ kind: "key", field: "f-1", key: "short", name: "x" })), null);
});

test("codes: anything else isn't a code (a wrong key, no note, garbage)", () => {
  assert.equal(readCode("hello"), null);
  assert.equal(readCode(writeCode({ kind: "pair", field: "f", key: "short", name: "x", note: "n" })), null);
  assert.equal(readCode("UCHI-SYNC1.bm90IGpzb24"), null);
  assert.equal(readCode(writeCode({ kind: "sync", field: "f", name: "x", note: "" })), null);
  assert.equal((readCode(writeCode({ kind: "reply", name: "", note: "n" })) as { name: string }).name, "A family phone");
});

const row = (id: string, updated_at: number, over: Record<string, unknown> = {}): Row & Record<string, unknown> => ({ id, household_id: "f", created_at: 0, updated_at, deleted_at: null, dirty: 0, name: id, ...over });

test("live sync plan: only what the other lacks, has older, or has at the same moment but different", () => {
  const mine = [row("new", 5), row("newer", 9), row("same", 5), row("older", 3), row("tie", 5, { name: "mine" })];
  const theirs = haves("spaces", [row("newer", 4), row("same", 5), row("older", 7), row("tie", 5, { name: "theirs" })]);
  assert.deepEqual(toSend("spaces", mine, theirs).map((r) => r.id).sort(), ["new", "newer", "tie"]);
  assert.equal(fingerprint("households", row("h", 1, { address: "A" })), fingerprint("households", row("h", 1, { address: "B" })), "this phone's own fields don't count");
});

test("live sync plan: two phones exchanging what the other lacks end up the same", () => {
  const a = [row("1", 5), row("2", 6, { name: "a" }), row("3", 2, { deleted_at: 2 })];
  const b = [row("1", 4), row("2", 6, { name: "b" }), row("4", 1)];
  const sendAB = toSend("spaces", a, haves("spaces", b));
  const sendBA = toSend("spaces", b, haves("spaces", a));
  const apply = (rows: Row[], incoming: Row[]) => {
    const m = new Map(rows.map((r) => [r.id, r]));
    for (const r of mergeRows("spaces", incoming.map((x) => m.get(x.id)), incoming, { dirty: 0 }).put) m.set(r.id, r);
    return [...m.values()].map((r) => shared("spaces", r)).sort((x, y) => String(x.id).localeCompare(String(y.id)));
  };
  assert.deepEqual(apply(a, sendBA), apply(b, sendAB));
});
