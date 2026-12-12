import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { ensureDemo } from "../src/lib/demo/story.ts";
import { SHARED_TABLES, shared } from "@uchibatake/core/merge";
import { misfit } from "@uchibatake/core/row-shape";

/*
 * The row shapes (@uchibatake/core/row-shape) against rows the app really writes: the demo
 * household has every kind of row. If a screen starts writing a field the shapes don't expect,
 * or the shapes ask for one the app doesn't write, this says which.
 */
test("row shape: every row of the demo household fits its table, as kept and as sent to family phones", async () => {
  const db = new FieldDB("row-shape-demo");
  await ensureDemo(db);
  for (const t of SHARED_TABLES) {
    const rows = await db[t].toArray();
    assert.ok(rows.length > 0, `the demo has ${t}`);
    for (const r of rows) {
      assert.equal(misfit(t, r), null, `${t} ${r.id}`);
      assert.equal(misfit(t, shared(t, r)), null, `${t} ${r.id}, as a family phone gets it`);
    }
  }
});
