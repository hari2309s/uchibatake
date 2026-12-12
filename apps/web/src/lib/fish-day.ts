/*
 * The fish's daily jobs (FI09, FI09b, FI16b), once a day: feeding by the water's temperature,
 * or taking it first; and a weekly water check once the fish are in (FAO 589 §8.5.2).
 * The rules are in @uchibatake/core/fish.
 */
import type { FieldDB } from "./data/db";
import { addTask, live } from "./data/repo";
import type { Task } from "@uchibatake/core/types";
import { CHECK_EVERY_DAYS, daysSinceCheck, feedingToday, waterTempNow } from "@uchibatake/core/fish";

export async function applyFishDay(db: FieldDB, today: string): Promise<void> {
  const [spaces, fish, checks, members, tasks] = await Promise.all([live(db.spaces), live(db.fish), live(db.water_checks), live(db.members), live(db.tasks)]);
  // Feeding is a child's job where there is one (FI09b), the youngest, as with the thermometer.
  const child = members.filter((m) => m.kind === "child").sort((a, b) => (a.age ?? 99) - (b.age ?? 99))[0];
  const base = { how: null, planting_ids: [], due_on: today, due_time: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "rule" as const } satisfies Partial<Task>;
  for (const s of spaces) {
    if (s.type !== "water" || !fish.some((f) => f.status === "home" && f.space_id === s.id)) continue;
    const here = checks.filter((c) => c.space_id === s.id);
    const where = s.name.toLowerCase();
    const feed = feedingToday(waterTempNow(here, today));
    if (feed.band === "unknown") {
      await addTask(db, { ...base, title: `Take the water's temperature in the ${where}`, detail: "Feeding goes by the water, not the air.", why: "No water temperature this week.", space_id: s.id, slot: "morning", assignee_id: null, rule_key: `fish:temp:${s.id}:${today}` });
    } else if (feed.band !== "resting") {
      await addTask(db, {
        ...base,
        title: child ? `${child.name} feeds the fish` : `Feed the fish in the ${where}`,
        detail: child ? `With a grown-up. ${feed.band === "slow" ? "Just a small pinch, if they come up for it." : "What they finish, then watch them eat."}` : feed.line,
        why: feed.band === "slow" ? "Cool water: they eat little." : "Watching them eat is the best time to see they're well.",
        space_id: s.id,
        slot: "morning",
        assignee_id: child?.id ?? null,
        rule_key: `fish:feed:${s.id}:${today}`,
      });
    }
    const since = daysSinceCheck(here, today);
    const open = tasks.some((t) => t.space_id === s.id && !t.done_at && !t.skipped_at && t.rule_key?.startsWith(`water-check:${s.id}:`));
    if (!open && (since === null || since >= CHECK_EVERY_DAYS)) {
      await addTask(db, { ...base, title: `Check the water in the ${where}`, detail: "A test kit and five minutes.", why: "Once a week while fish are in it.", space_id: s.id, slot: null, assignee_id: null, rule_key: `water-check:${s.id}:${today}` });
    }
  }
}
