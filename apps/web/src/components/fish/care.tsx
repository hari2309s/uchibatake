"use client";

import { FAO_AQUAPONICS, FISH, fishById, fishMarket, FISH_RULES, type Fish } from "@uchibatake/content";
import { addDays } from "@uchibatake/core/dates";
import { fishFor, nextSettlingCheck, readCheck, SETTLING_DAYS, settlingDay, STAND_DAYS, waterReady } from "@uchibatake/core/fish";
import type { Space, WaterCheck } from "@uchibatake/core/types";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackBar, CloseButton } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chips } from "@/components/ui/choice";
import { cn } from "@/components/ui/cn";
import { Enso } from "@/components/ui/enso";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { PageLoader } from "@/components/ui/page-loader";
import { Seal } from "@/components/ui/seal";
import { Column } from "@/components/ui/shell";
import { StepView } from "@/components/ui/step-view";
import { useFish, useHousehold, useMembers, useSpace, useWaterChecks } from "@/lib/data/hooks";
import { meOf } from "@/lib/data/me";
import { useData } from "@/lib/data/provider";
import { addJournalEntry, addTask, create, householdId, update } from "@/lib/data/repo";
import { applyFishDay } from "@/lib/fish-day";
import { useToday } from "@/lib/use-today";

/*
 * Fish, Phase B: getting the water ready (FI05), checking it (FI08) and bringing
 * the fish home (FI06). Steps and thresholds are FAO 589's (§3.4.3, §5.4, §7.3, §7.5).
 */

const i = (n: number) => ({ "--i": n }) as React.CSSProperties;
const NUMERALS = ["一", "二", "三"];
const spaceHref = (s: Space, view?: string) => `/spaces/${encodeURIComponent(s.id)}${view ? `/${view}` : ""}`;
const longDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

/** The one water-check job: the next check, as a rule job (one per space and day, never twice). */
async function scheduleCheck(db: Parameters<typeof addTask>[0], space: Space, on: string, why: string) {
  await addTask(db, {
    title: `Check the water in the ${space.name.toLowerCase()}`,
    detail: "A test kit and five minutes.",
    how: null,
    why,
    space_id: space.id,
    planting_ids: [],
    due_on: on,
    due_time: null,
    slot: null,
    assignee_id: null,
    done_at: null,
    done_by: null,
    snoozed_until: null,
    skipped_at: null,
    source: "rule",
    rule_key: `water-check:${space.id}:${on}`,
  });
}

function useWaterSpace(id: string) {
  const space = useSpace(id);
  const checks = useWaterChecks(id);
  const fish = useFish(id);
  const today = useToday();
  return { space, checks, fish, today, loading: space === undefined || !checks || !fish || !today };
}

/** FI05 Getting the water ready: fill and let it stand, feed the helpers, check every 2–3 days. */
export function SettleWater({ id }: { id: string }) {
  const { db } = useData();
  const { space, checks, today, loading } = useWaterSpace(id);
  const [busy, setBusy] = useState(false);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space || !checks || !today) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  const day = settlingDay(space, today);
  const ready = waterReady(checks);
  const next = nextSettlingCheck(space, checks);
  const filled = async () => {
    setBusy(true);
    try {
      await update(db.spaces, space.id, { water: { ...space.water!, filled_on: today } });
      await scheduleCheck(db, space, addDays(today, STAND_DAYS + 1), "The water is settling: check it every 2–3 days.");
    } finally {
      setBusy(false);
    }
  };
  const steps: [string, string, boolean][] = [
    ["Fill, and let it stand 2 days", "Rainwater is best. Tap water needs about 2 days standing, so the chlorine can go.", !!day && day > STAND_DAYS],
    ["Add a small pinch of finely ground fish food, little and often", "It feeds the tiny helpers that clean the water. A little too little is better than too much.", false],
    ["Check the water every 2–3 days", next && day ? `Next check: ${longDay(next < today ? today : next)}` : "Starts once it's filled.", false],
  ];
  return (
    <div className="flex min-h-full flex-1 flex-col pb-[34px]">
      <BackBar href={spaceHref(space)} label={space.name} />
      <div className="flex items-center gap-5 px-8 pt-2">
        {day ? <Enso value={Math.min(100, (day / SETTLING_DAYS[1]) * 100)} size={72} closed={ready} label={`Day ${day} of about ${SETTLING_DAYS[0]}–${SETTLING_DAYS[1]}`} /> : null}
        <div className="flex flex-col gap-1">
          {day ? <span className="text-[15px] uppercase tracking-[.12em] text-ink-soft">Day {day} of about {SETTLING_DAYS[0]}–{SETTLING_DAYS[1]}</span> : null}
          <h1 className="rise font-mincho text-[28px] font-normal leading-[1.2]">{ready ? "The water is ready" : "The water is settling"}</h1>
        </div>
      </div>
      <p className="rise px-8 pt-2 body-copy" style={i(1)}>
        New water needs a few weeks before fish can live in it, up to two months when it&apos;s cool.
      </p>
      <ol className="m-0 flex list-none flex-col px-8 pt-4">
        {steps.map(([t, d, done], k) => (
          <li key={t} className="rise flex gap-4 border-t border-rule py-3.5 last:border-b" style={i(k + 2)}>
            <span aria-hidden className="w-6 flex-none font-mincho text-[22px]">
              {NUMERALS[k]}
            </span>
            <span className="flex flex-1 flex-col gap-1">
              <span className="text-[17px]">{t}</span>
              <span className="text-[16px] text-ink-soft">{d}</span>
            </span>
            {done ? <Seal kind="済" size={30} /> : null}
          </li>
        ))}
      </ol>
      {checks.length ? (
        <section className="rise flex flex-col px-8 pt-5" style={i(5)} aria-label="Checks so far">
          <span className="pb-1 text-[16px] text-ink-soft">Checks so far</span>
          {[...checks].reverse().map((c) => {
            const d = settlingDay({ water: space.water }, c.on);
            return (
              <div key={c.id} className="flex min-h-11 items-center justify-between border-t border-rule text-[16px] last:border-b">
                <span>{d ? `Day ${d}` : longDay(c.on)}</span>
                <span className="text-ink-soft">{c.nitrite === 0 && c.ammonia !== null && c.ammonia < 1 ? "Getting there" : "Still settling"}</span>
              </div>
            );
          })}
        </section>
      ) : null}
      <Hitokoto className="rise mx-8 mt-5">Keepers call this the nitrogen cycle. Good bacteria grow and turn fish waste into something plants can use.</Hitokoto>
      <div className="mt-auto flex flex-col gap-2.5 px-8 pt-8">
        {!day ? (
          <Button className="w-full" disabled={busy} onClick={filled}>
            We filled it today
          </Button>
        ) : (
          <ButtonLink href={spaceHref(space, "check")} variant={ready ? "outline" : "primary"} className="w-full">
            Add a check
          </ButtonLink>
        )}
        {ready ? (
          <ButtonLink href={spaceHref(space, "fish-home")} variant="accent" className="w-full">
            Ready for fish
          </ButtonLink>
        ) : (
          <span className="flex min-h-14 items-center justify-center border border-dashed border-rule-dash text-[17px] text-ink-soft">Ready for fish · after two good checks</span>
        )}
      </div>
    </div>
  );
}

const FIELDS: { key: keyof Pick<WaterCheck, "temp" | "ammonia" | "nitrite" | "nitrate" | "ph">; label: string; unit: string }[] = [
  { key: "temp", label: "Temperature", unit: "°C" },
  { key: "ammonia", label: "Ammonia", unit: "mg/L" },
  { key: "nitrite", label: "Nitrite", unit: "mg/L" },
  { key: "nitrate", label: "Nitrate", unit: "mg/L" },
  { key: "ph", label: "pH", unit: "" },
];

/** FI08 Check the water: type what the test kit shows; each number gets a plain meaning. */
export function CheckWater({ id }: { id: string }) {
  const { db, session } = useData();
  const router = useRouter();
  const members = useMembers();
  const { space, fish, today, loading } = useWaterSpace(id);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space || !fish || !today) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  const home = fish.filter((f) => f.status === "home");
  const kind: Fish | null = home.length ? (fishById(home[0].fish_id) ?? null) : null;
  const settling = !home.length;
  const n = (k: string) => {
    const v = (vals[k] ?? "").replace(",", ".").trim();
    return v && Number.isFinite(Number(v)) ? Number(v) : null;
  };
  const draft = { temp: n("temp"), ammonia: n("ammonia"), nitrite: n("nitrite"), nitrate: n("nitrate"), ph: n("ph") };
  const readings = readCheck({ ...draft } as WaterCheck, { settling, plantsOnTop: space.water?.kind === "tub-plants", fish: kind });
  const by = (k: string) => readings.find((r) => r.key === k);
  const action = readings.find((r) => r.attention);
  const save = async () => {
    setBusy(true);
    try {
      await create(db.water_checks, { space_id: space.id, on: today, ...draft, by: meOf(members, session)?.id ?? null }, await householdId(db));
      // Settling: the next check in 3 days. With fish: only when something needs another look.
      // A temperature now can bring today's feeding job (it went by the water's temperature).
      if (!settling) await applyFishDay(db, today);
      if (settling) await scheduleCheck(db, space, addDays(today, 3), "The water is settling: check it every 2–3 days.");
      else if (action) await scheduleCheck(db, space, addDays(today, 2), "The last check needed attention: check again in 2–3 days.");
      router.replace(spaceHref(space, settling ? "settle" : undefined));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Column>
      <div className="flex justify-end px-5 pt-2">
        <CloseButton href={spaceHref(space, settling ? "settle" : undefined)} />
      </div>
      <div className="flex flex-col gap-1.5 px-8">
        <h1 className="rise font-mincho text-[30px] font-normal">Check the water</h1>
        <p className="rise body-copy" style={i(1)}>
          Type what your test kit shows. Leave out what you didn&apos;t measure.
        </p>
      </div>
      <div className="flex flex-col px-8 pt-3">
        {FIELDS.map((f, k) => {
          const r = by(f.key);
          return (
            <div key={f.key} className="rise flex items-end justify-between gap-4 border-t border-rule py-2.5 last:border-b" style={i(k + 2)}>
              <span className="flex flex-col gap-0.5">
                <span className="text-[17px]">{f.label}</span>
                <span className={cn("text-[16px]", r?.attention ? "text-ink" : "text-ink-soft")}>{r ? r.meaning.split(". ")[0] : f.unit || " "}</span>
              </span>
              <input aria-label={`${f.label}${f.unit ? ` in ${f.unit}` : ""}`} inputMode="decimal" value={vals[f.key] ?? ""} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value.replace(/[^\d.,-]/g, "") })} className="h-11 w-24 border-b-[1.5px] border-ink bg-transparent text-right font-mincho text-[22px] text-ink" />
            </div>
          );
        })}
      </div>
      {action ? (
        <p className="rise flex gap-3 px-8 pt-4 text-[17px]" style={i(8)}>
          <span aria-hidden className="font-mincho text-[20px]">一</span>
          {action.meaning.split(". ").slice(1).join(". ") || action.meaning}
        </p>
      ) : null}
      <p className="px-8 pt-4 text-[15px] text-ink-soft">
        Safe ranges from:{" "}
        <a href={FAO_AQUAPONICS.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
          {FAO_AQUAPONICS.title}
        </a>
        . Checks stay on this phone unless you share your field.
      </p>
      <div className="mt-auto px-8 pb-[34px] pt-6">
        <Button className="w-full" disabled={busy || Object.values(draft).every((v) => v === null)} onClick={save}>
          Save check
        </Button>
      </div>
    </Column>
  );
}

/** FI06 Bringing the fish home: settle them in (§7.5), then how many, which, and who let them in. */
export function FishHome({ id }: { id: string }) {
  const { db, session } = useData();
  const router = useRouter();
  const household = useHousehold();
  const members = useMembers();
  const { space, fish, today, loading } = useWaterSpace(id);
  const [stage, setStage] = useState<"steps" | "form" | "done">("steps");
  // Whether these were the first fish here, as it was when they came in (the list updates after saving).
  const [wasFirst, setWasFirst] = useState(false);
  const [count, setCount] = useState("");
  const [kindId, setKindId] = useState<string | null>(null);
  const [who, setWho] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space || !fish || !today || !members) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  const market = fishMarket(household?.country);
  const notHere = market ? FISH_RULES[market].notHere : {};
  const options = FISH.filter((f) => f.where === "outdoors" && !notHere[f.id]);
  const first = !fish.length;
  const litres = space.water?.litres ?? null;
  const chosen = kindId ? fishById(kindId) : null;
  const most = chosen && litres ? fishFor(litres, chosen) : null;

  if (stage === "steps")
    return (
      <StepView
        title="Bringing the fish home"
        numerals
        closeHref={spaceHref(space)}
        doneLabel="They're in"
        onDone={() => setStage("form")}
        steps={[
          { heading: "Float the closed bag on the water for at least 15 minutes.", detail: "So the water in the bag warms or cools to yours." },
          { heading: "Add small amounts of your water to the bag, over at least 15 minutes.", detail: "If your water's pH is more than 0.5 away from the shop's, take a day: keep them in their own water with air, and add yours slowly." },
          { heading: "Tip the bag gently and let them swim out.", detail: "Watch them for a while. Calm swimming is a good sign." },
        ]}
      />
    );

  const save = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const hid = await householdId(db);
      await create(db.fish, { space_id: space.id, fish_id: chosen.id, count: Math.max(1, Math.round(Number(count) || 1)), home_on: today, by: who, status: "home", ended_on: null, end: null }, hid);
      const writer = meOf(members, session)?.id ?? members[0]?.id;
      const names = members.filter((m) => who.includes(m.id)).map((m) => m.name);
      if (writer)
        await addJournalEntry(db, {
          writer_id: writer,
          written_on: today,
          title: first ? "Our first fish are home" : "More fish are home",
          text: `${count || 1} ${chosen.name.toLowerCase()} into the ${space.name.toLowerCase()}${names.length ? `, let in by ${names.join(" and ")}` : ""}.`,
          seal: first ? "魚" : null,
          planting_ids: [],
          space_ids: [space.id],
          photo_ids: [],
          kind: "note",
        });
      setWasFirst(first);
      setStage("done");
    } finally {
      setBusy(false);
    }
  };

  if (stage === "done")
    return (
      <Column>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
          {wasFirst ? <Seal kind="魚" size={72} press /> : null}
          <h1 className="font-mincho text-[30px] font-normal">{wasFirst ? "Your first fish are home" : "They're home"}</h1>
          <span className="text-[16px] text-ink-soft">{longDay(today)} · saved to the journal</span>
        </div>
        <div className="px-8 pb-[34px]">
          <Button className="w-full" onClick={() => router.replace(spaceHref(space))}>
            Done
          </Button>
        </div>
      </Column>
    );

  return (
    <Column>
      <div className="flex justify-end px-5 pt-2">
        <CloseButton href={spaceHref(space)} />
      </div>
      <div className="flex flex-1 flex-col gap-5 px-8">
        <h1 className="rise font-mincho text-[30px] font-normal">Who came home?</h1>
        <fieldset className="rise flex flex-col gap-2" style={i(1)}>
          <legend className="pb-2 text-[16px] text-ink-soft">Kind</legend>
          {options.map((f) => (
            <label key={f.id} className={cn("tap flex min-h-14 cursor-pointer items-center justify-between border px-4 text-[17px]", kindId === f.id ? "border-2 border-ink" : "border-rule")}>
              <span>{f.name}</span>
              <input type="radio" name="fish-kind" className="sr-only" checked={kindId === f.id} onChange={() => setKindId(f.id)} />
              {litres ? <span className="text-[15px] text-ink-soft">up to {fishFor(litres, f)} grown</span> : null}
            </label>
          ))}
        </fieldset>
        <div className="rise" style={i(2)}>
          <Field label="How many" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, ""))} />
          {most !== null && Number(count) > most ? <p className="pt-2 text-[16px]">That&apos;s more than this water can hold once they&apos;re grown (up to {most}). Fewer fish keep the water healthier.</p> : null}
        </div>
        {members.length ? (
          <div className="rise" style={i(3)}>
            <Chips legend="Who let them in" options={members.map((m) => ({ value: m.id, label: m.name }))} value={who} onChange={setWho} />
          </div>
        ) : null}
      </div>
      <div className="px-8 pb-[34px] pt-6">
        <Button variant="accent" className="w-full" disabled={busy || !chosen} onClick={save}>
          Done
        </Button>
      </div>
    </Column>
  );
}
