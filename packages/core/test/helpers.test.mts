import { CROPS, clashes } from "@uchibatake/content";
import { assert, test } from "./t.mts";
import { addDays, isoDate, parseIsoDate } from "../src/dates.ts";
import { capitalise, dateWords, listWords, numberWord, pluralName } from "../src/words.ts";
import { CATCH_UP_MIN, isDue, localNow, wakeTime } from "../src/push-time.ts";
import { isIndoors, spaceLine } from "../src/space-words.ts";
import { distanceKm, roughArea, roundCoord, seasonTableFor } from "../src/place.ts";
import { companionNote } from "../src/companions.ts";
import { planting, space } from "./make.mts";

test("dates: local YYYY-MM-DD, parsed at midday, and day steps across months and years", () => {
  assert.equal(isoDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(parseIsoDate("2026-03-29").getHours(), 12);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
});

test("words: numbers, lists, capitals and gentle dates", () => {
  assert.equal(numberWord(0), "no one");
  assert.equal(numberWord(6), "six");
  assert.equal(numberWord(13), "13");
  assert.equal(listWords([]), "");
  assert.equal(listWords(["kale"]), "kale");
  assert.equal(listWords(["kale", "leeks", "basil"]), "kale, leeks and basil");
  assert.equal(capitalise("kale"), "Kale");
  assert.equal(capitalise(""), "");
  assert.equal(dateWords("03-05"), "early March");
  assert.equal(dateWords("12-15"), "mid-December");
  assert.equal(dateWords("05-28"), "late May");
});

test("push time: notes wake on the quarter hour, never earlier than chosen", () => {
  assert.deepEqual(wakeTime("08:00"), { hour: 8, minute: 0 });
  assert.deepEqual(wakeTime("08:10"), { hour: 8, minute: 15 });
  assert.deepEqual(wakeTime("23:50"), { hour: 0, minute: 0 });
});

test("push time: due once a day, in the family's own time zone, within the catch-up window", () => {
  const sub = { hour: 8, minute: 0, tz: "Europe/Amsterdam", last_sent_on: null };
  // 07:30 UTC is 08:30 in Amsterdam in winter.
  const at = new Date(Date.UTC(2026, 11, 5, 7, 30));
  assert.deepEqual(localNow(at, "Europe/Amsterdam"), { minutes: 8 * 60 + 30, date: "2026-12-05", weekday: 6 });
  assert.equal(isDue(sub, at).due, true);
  assert.equal(isDue({ ...sub, last_sent_on: "2026-12-05" }, at).due, false, "already sent today");
  assert.equal(isDue(sub, new Date(Date.UTC(2026, 11, 5, 6, 59))).due, false, "too early");
  assert.equal(isDue(sub, new Date(at.getTime() + CATCH_UP_MIN * 60_000)).due, false, "too late to catch up");
  assert.equal(localNow(at, "Not/AZone").minutes, 7 * 60 + 30, "an unknown zone reads as UTC");
  // Once a week: only on its local day (2026-12-05 is a Saturday).
  assert.equal(isDue({ ...sub, weekday: 6 }, at).due, true, "weekly, on its day");
  assert.equal(isDue({ ...sub, weekday: 0 }, at).due, false, "weekly, another day");
  // 23:30 UTC on Saturday is already Sunday in Amsterdam.
  assert.equal(localNow(new Date(Date.UTC(2026, 11, 5, 23, 30)), "Europe/Amsterdam").weekday, 0);
});

test("spaces: indoors, and one short line for each kind", () => {
  assert.equal(isIndoors(space("a", { type: "windowsill" })), true);
  assert.equal(isIndoors(space("a", { type: "rack" })), true);
  assert.equal(isIndoors(space("a", { type: "balcony" })), false);
  assert.equal(isIndoors(null), false);
  assert.equal(spaceLine(space("a", { facing: "SW" })), "South-west");
  assert.equal(spaceLine(space("a", { sun: "part" })), "Part sun");
  assert.equal(spaceLine(space("a", { type: "backyard", ground: "Open ground · clay soil", facing: "S" })), "Open ground · south");
  assert.equal(spaceLine(space("a", { type: "rack", rack: { shelves: 4, medium: "water", light: "yes", light_on: "06:00", light_off: "20:00" } })), "4 shelves · water-grown · light 06:00–20:00");
  assert.equal(spaceLine(space("a", { type: "greenhouse", size_note: "About 3 m by 2 m", greenhouse: { heated: "frost", vents: [] } })), "About 3 m by 2 m · frost-free");
});

test("place: about a kilometre, never the exact spot", () => {
  assert.equal(roundCoord(52.374031), 52.37);
  assert.deepEqual(roughArea(52.37403, 4.88969), { lat: 52.37, lon: 4.89 });
  const km = distanceKm({ lat: 52.37, lon: 4.9 }, { lat: 52.09, lon: 5.12 });
  assert.ok(km > 30 && km < 40, `Amsterdam–Utrecht ${km}`);
  assert.equal(seasonTableFor({ lat: 52.35, lon: 4.9 }), "amsterdam");
  assert.equal(seasonTableFor({ lat: 51.44, lon: 5.48 }), null, "Eindhoven is outside the Amsterdam table");
});

test("companions: a clash in the same space is named, as lore; other spaces and ended plants are fine", () => {
  let pair: [string, string] | null = null;
  for (const a of CROPS) for (const b of CROPS) if (!pair && a.id !== b.id && clashes(a.id, b.id)) pair = [a.id, b.id];
  assert.ok(pair, "the crop data has at least one pair kept apart");
  const [a, b] = pair!;
  const bed = space("bed", { name: "Back garden", type: "backyard" });
  const note = companionNote(a, bed, [planting("p", { crop_id: b, space_id: "bed" })]);
  assert.match(note!, /gardeners have long said/);
  assert.match(note!, /back garden/);
  assert.equal(companionNote(a, bed, [planting("p", { crop_id: b, space_id: "elsewhere" })]), null);
  assert.equal(companionNote(a, bed, [planting("p", { crop_id: b, space_id: "bed", status: "ended" })]), null);
  assert.equal(companionNote(a, undefined, []), null);
});

test("companions: the verb agrees with the neighbour's name", () => {
  const bed = space("bed", { name: "Back garden", type: "backyard" });
  assert.ok(clashes("garlic", "broad-beans"), "garlic and broad beans are kept apart in the data");
  assert.match(companionNote("garlic", bed, [planting("p", { crop_id: "broad-beans", space_id: "bed" })])!, /^Your broad beans grow in the back garden too/);
  assert.match(companionNote("broad-beans", bed, [planting("p", { crop_id: "garlic", space_id: "bed" })])!, /^Your garlic grows in the back garden too/);
});

test("words: plural crop names take a plural verb; the rule is checked against every crop", () => {
  assert.equal(pluralName("Broad beans"), true);
  assert.equal(pluralName("Pumpkins and squash"), true);
  assert.equal(pluralName("Kale"), false);
  const plurals = CROPS.map((c) => c.name).filter(pluralName).sort();
  assert.deepEqual(plurals, ["Aubergines", "Blueberries", "Broad beans", "Carrots", "Chives", "Cucumbers", "Dwarf French beans", "Green onions", "Leeks", "Onions", "Pea shoots", "Peppers", "Potatoes", "Pumpkins and squash", "Runner beans", "Strawberries", "Tomatoes", "Turnips"], "a new crop name: check the rule reads it right, then add it here");
});
