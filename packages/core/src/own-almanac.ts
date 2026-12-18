import { cropById } from "@uchibatake/content";
import { formatDay, parseIsoDate } from "./dates.ts";
import type { Harvest, Planting, Space } from "./types.ts";
import { numberWord } from "./words.ts";

/*
 * The family's own almanac: what actually happened in their field, from their
 * own records, set beside what the guide says. Only facts the records hold:
 * when each planting started, when it was first picked, how it ended. Nothing
 * is predicted from it and nothing leaves the phone; it's for reading.
 */

export interface PastPlanting {
  planting: Planting;
  spaceName: string | null;
  /** First picking (YYYY-MM-DD), if any. */
  firstPick: string | null;
  /** Days from sowing to the first picking, for plantings started from seed and picked. */
  daysToPick: number | null;
  /** One plain line: "Sown 3 March on the balcony. First picked 41 days later." */
  line: string;
}

export interface OwnAlmanac {
  past: PastPlanting[];
  /** The source's days from sowing to a first picking, when it gives one. */
  guideDays: number | null;
  /** The family's own days to a first picking (the middle one), from seed-sown plantings they picked. */
  ownDays: number | null;
  /** Their own record beside the guide, in words, or null when there's nothing to compare. */
  compare: string | null;
}

const LOST: Record<NonNullable<Planting["lost_cause"]>, string> = {
  cold: "Lost to the cold",
  dry: "Lost when it dried out",
  pests: "Lost to pests",
  unsure: "Didn't make it",
};

const START: Record<Planting["start_method"], string> = { seed: "Sown", plant: "Planted", scraps: "Started from scraps", existing: "Already growing" };

const days = (from: string, to: string) => Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / 86_400_000);

/** "3 March", with the year when it isn't this year's ("3 March 2025"). */
function on(iso: string, today: string): string {
  return formatDay(iso, iso.slice(0, 4) === today.slice(0, 4) ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
}

/** Past and present plantings of one crop in this field, newest first, at most `limit`. */
export function ownAlmanac(cropId: string, plantings: Planting[], harvests: Harvest[], spaces: Space[], today: string, limit = 3): OwnAlmanac {
  const mine = plantings
    .filter((p) => p.crop_id === cropId && !p.deleted_at && p.status !== "planned" && p.started_on <= today)
    .sort((a, b) => b.started_on.localeCompare(a.started_on));
  const past = mine.map((p): PastPlanting => {
    const picks = harvests.filter((h) => h.planting_id === p.id && !h.deleted_at).map((h) => h.picked_on).sort();
    const firstPick = picks[0] ?? null;
    // A picking dated before the sowing (a start date edited later) has no days to count.
    const daysToPick = p.start_method === "seed" && firstPick && firstPick >= p.started_on ? days(p.started_on, firstPick) : null;
    const space = spaces.find((s) => s.id === p.space_id) ?? null;
    const parts = [`${START[p.start_method]} ${on(p.started_on, today)}${space ? `, ${space.name}` : ""}.`];
    if (firstPick) parts.push(daysToPick !== null ? `First picked ${daysToPick} days later.` : `First picked ${on(firstPick, today)}.`);
    if (p.status === "lost") parts.push(`${LOST[p.lost_cause ?? "unsure"]}${p.ended_on ? `, ${on(p.ended_on, today)}` : ""}.`);
    else if (!firstPick && p.status === "ended") parts.push("Finished without a picking noted.");
    return { planting: p, spaceName: space?.name ?? null, firstPick, daysToPick, line: parts.join(" ") };
  });

  const guideDays = cropById(cropId)?.daysToFirstPick ?? null;
  const own = past.map((x) => x.daysToPick).filter((d): d is number => d !== null).sort((a, b) => a - b);
  const ownDays = own.length ? own[Math.floor((own.length - 1) / 2)] : null;
  let compare: string | null = null;
  if (ownDays !== null && guideDays !== null) {
    const [times, came] = own.length === 1 ? ["Last time", "came"] : [`Over ${numberWord(own.length)} sowings`, "usually came"];
    const diff = ownDays - guideDays;
    // Within a few days is the same, as far as anyone can tell.
    compare =
      Math.abs(diff) <= 3
        ? `${times}, your first picking ${came} about when the guide says (${guideDays} days).`
        : `${times}, your first picking ${came} ${Math.abs(diff)} days ${diff > 0 ? "later" : "sooner"} than the guide's ${guideDays}.`;
  }
  return { past: past.slice(0, limit), guideDays, ownDays, compare };
}
