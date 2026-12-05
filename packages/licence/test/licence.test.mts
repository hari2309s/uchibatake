import { assert, test } from "./t.mts";
import { findKey, fromB64url, issueActivation, issueLicence, newKeyPair, newLicenceId, readActivation, readLicence, seatHash, toB64url } from "../src/index.ts";

const us = await newKeyPair();
const them = await newKeyPair();
const id = newLicenceId();
const licence = { id, product: "offline" as const, seats: 5, issued: "2026-12-05" };
const key = await issueLicence(licence, us.secretKey);

test("a licence key reads back with our public key, and carries nothing about the buyer", async () => {
  assert.match(key, /^UCHI1-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(await readLicence(key, us.publicKey), { v: 1, ...licence });
  const note = JSON.parse(new TextDecoder().decode(fromB64url(key.slice(6).split(".")[0])!));
  assert.deepEqual(Object.keys(note).sort(), ["id", "issued", "product", "seats", "v"]);
});

test("a key signed by anyone else, or changed in any way, is refused", async () => {
  assert.equal(await readLicence(key, them.publicKey), null, "someone else's public key");
  assert.equal(await readLicence(await issueLicence(licence, them.secretKey), us.publicKey), null, "signed by someone else");
  const [payload, sig] = key.slice(6).split(".");
  const more = toB64url(new TextEncoder().encode(JSON.stringify({ v: 1, ...licence, seats: 50 })));
  assert.equal(await readLicence(`UCHI1-${more}.${sig}`, us.publicKey), null, "more seats, same signature");
  const flipped = sig.slice(0, -2) + (sig.at(-2) === "A" ? "B" : "A") + sig.at(-1);
  assert.equal(await readLicence(`UCHI1-${payload}.${flipped}`, us.publicKey), null, "a changed signature");
  assert.equal(await readLicence("UCHI1-abc.def", us.publicKey), null);
  assert.equal(await readLicence("hello", us.publicKey), null);
  assert.equal(await readLicence(key, "not-a-key"), null);
});

test("a key is found in what people paste: spaces, line breaks, a whole link", () => {
  const broken = key.match(/.{1,20}/g)!.join("\n  ");
  assert.equal(findKey(broken), key);
  assert.equal(findKey(`https://uchibatake.app/licence#${key}`), key);
  assert.equal(findKey(`licence=${key}&x=1`), key);
  assert.equal(findKey("nothing here"), null);
});

test("an activation holds for this licence and this phone only", async () => {
  const seat = await seatHash("phone-a", id);
  const activation = await issueActivation({ lic: id, seat, at: "2026-12-05" }, us.secretKey);
  assert.deepEqual(await readActivation(activation, us.publicKey, { licence: id, seat }), { v: 1, lic: id, seat, at: "2026-12-05" });
  assert.equal(await readActivation(activation, us.publicKey, { licence: id, seat: await seatHash("phone-b", id) }), null, "another phone");
  assert.equal(await readActivation(activation, us.publicKey, { licence: newLicenceId(), seat }), null, "another licence");
  assert.equal(await readActivation(activation, them.publicKey, { licence: id, seat }), null, "someone else's key");
});

test("a licence can't pass as an activation, nor the other way round", async () => {
  const seat = await seatHash("phone-a", id);
  const activation = await issueActivation({ lic: id, seat, at: "2026-12-05" }, us.secretKey);
  assert.equal(await readLicence(`UCHI1-${activation}`, us.publicKey), null);
  assert.equal(await readActivation(key.slice(6), us.publicKey, { licence: id, seat }), null);
});

test("seats: the same phone gets a different seat on every licence; the server never sees the phone's id", async () => {
  const a = await seatHash("phone-a", id);
  assert.equal(a, await seatHash("phone-a", id));
  assert.notEqual(a, await seatHash("phone-a", newLicenceId()));
  assert.ok(!a.includes("phone"));
});

test("a licence that isn't one is refused when issued", async () => {
  await assert.rejects(() => issueLicence({ ...licence, seats: 0 }, us.secretKey));
  await assert.rejects(() => issueLicence({ ...licence, issued: "5 Dec" }, us.secretKey));
  await assert.rejects(() => issueLicence(licence, "short"));
});
