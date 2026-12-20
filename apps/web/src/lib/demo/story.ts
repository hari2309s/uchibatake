import { getMeta, setMeta, type FieldDB } from "../data/db";
import { live } from "../data/repo";

/**
 * The demo story's version. Raise it whenever the story changes (new spaces, fish, jobs), so a demo
 * opened before then is loaded again: otherwise it's seeded only once, and keeps the old story.
 */
export const DEMO_STORY = 3; // 2: the back garden pond and its 8 carp; 3: the youngest is Fleur

/**
 * Loads the demo's story when it's first opened, or when it's from an older story (the demo's own
 * changes go with it: it's a demo). The story itself (seed.ts) is loaded only when needed, and the
 * check is made again inside one transaction, so two runs at once (StrictMode, two tabs) load it once.
 */
export async function ensureDemo(db: FieldDB): Promise<string> {
  const fresh = async () => !!(await live(db.households))[0] && (await getMeta<number>(db, "demoStory")) === DEMO_STORY;
  if (!(await fresh())) {
    const { seedDemo } = await import("./seed");
    await db.transaction("rw", db.tables, async () => {
      if (await fresh()) return;
      await Promise.all(db.tables.map((t) => t.clear()));
      await seedDemo(db);
      await setMeta(db, "demoStory", DEMO_STORY);
    });
  }
  return (await live(db.households))[0].id;
}
