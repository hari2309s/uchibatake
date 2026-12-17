import { assert, test } from "./t.mts";
import { formatDay, isoDate, parseIsoDate } from "../src/dates.ts";

test("dates: a stored day reads as that same day, written out", () => {
  assert.equal(formatDay("2026-11-23", { weekday: "long" }), "Monday");
  assert.equal(formatDay("2026-11-23", { day: "numeric", month: "long" }), "23 November");
  // The first day of a month after a DST change still reads as that day, not the one before.
  assert.equal(formatDay("2026-11-01", { weekday: "short", day: "numeric", month: "short" }), "Sun 1 Nov");
  assert.equal(isoDate(parseIsoDate("2026-03-29")), "2026-03-29");
});
