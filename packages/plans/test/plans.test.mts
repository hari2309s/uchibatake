import { assert, test } from "./t.mts";
import { can, FEATURES, INCLUDES, networkFor, PLANS, whyNot } from "../src/index.ts";

test("plans match what's sold: Field, Field+ (the trial too), Offline", () => {
  assert.deepEqual([...INCLUDES.field].sort(), ["closed-app-notes", "edit", "photo-check"]);
  assert.deepEqual([...INCLUDES["field-plus"]].sort(), ["closed-app-notes", "edit", "fish", "microclimates", "photo-check", "sensors", "share-server"]);
  assert.deepEqual(INCLUDES.trial, INCLUDES["field-plus"]);
  assert.deepEqual([...INCLUDES.offline].sort(), ["edit", "fish", "microclimates", "photo-check", "sensors", "share-phone"]);
});

test("Offline: everything that runs on the phone, nothing that needs our servers", () => {
  for (const f of ["closed-app-notes", "share-server"] as const) assert.equal(can("offline", f), false, f);
  assert.equal(can("offline", "photo-check"), true, "the photo check uses the family's own key, not our servers");
  for (const f of ["edit", "microclimates", "sensors"] as const) assert.equal(can("offline", f), true, f);
  assert.deepEqual(networkFor("offline"), { analytics: false, accounts: false, push: false, weather: true, licenceCheck: true });
});

test("before payments open, everything built stays open; after a plan ends, the field is still readable", () => {
  for (const f of ["edit", "photo-check", "closed-app-notes", "microclimates", "sensors", "share-server", "share-phone"] as const) assert.equal(can("preview", f), true, f);
  assert.equal(can("preview", "fish"), false, "not built yet");
  for (const f of FEATURES) assert.equal(can("lapsed", f), false);
  assert.match(whyNot("lapsed", "edit")!, /still here to read/);
});

test("every missing feature says why, in words; nothing is missing without a reason", () => {
  assert.equal(whyNot("offline", "photo-check"), null);
  assert.equal(whyNot("offline", "closed-app-notes"), "Notes while the app is closed need our servers, so Offline doesn't include them. Field and Field+ do.");
  assert.equal(whyNot("field", "sensors"), "Field+ includes sensors.");
  assert.equal(whyNot("trial", "share-phone"), "Sharing phone to phone is part of Offline.");
  assert.equal(whyNot("field-plus", "sensors"), null);
  for (const p of PLANS) for (const f of FEATURES) assert.equal(whyNot(p, f) === null, can(p, f), `${p} ${f}`);
});
