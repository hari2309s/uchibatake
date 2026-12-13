"use client";

import { EU_IAS, FAO_AQUAPONICS, fishById, FISH_HARVEST, JP_KHV, POND_FEED, RHS_POND } from "@uchibatake/content";
import { feedingToday, waterTempNow } from "@uchibatake/core/fish";
import type { FishStock, Space } from "@uchibatake/core/types";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackBar, CloseButton } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { Seal } from "@/components/ui/seal";
import { StepView } from "@/components/ui/step-view";
import { Chips } from "@/components/ui/choice";
import { PageLoader } from "@/components/ui/page-loader";
import { Column } from "@/components/ui/shell";
import { useFish, useMembers, useSpace, useWaterChecks } from "@/lib/data/hooks";
import { meOf } from "@/lib/data/me";
import { useData } from "@/lib/data/provider";
import { addJournalEntry, update } from "@/lib/data/repo";
import { useToday } from "@/lib/use-today";

/*
 * Fish, Phase B slice 4: feeding (FI09), looking after them (FI11) and when things end (FI15).
 * Feeding by water temperature is POND-FEED's; the rest is FAO 589 (§7.2, §7.3.3, §7.6, §8.5.1).
 * Harvest (FI12) is RSPCA's humane method, with what's known about carp (FISH_HARVEST's sources).
 */

const i = (n: number) => ({ "--i": n }) as React.CSSProperties;
const spaceHref = (s: Pick<Space, "id">, view?: string) => `/spaces/${encodeURIComponent(s.id)}${view ? `/${view}` : ""}`;

function Sources({ items }: { items: { title: string; url: string }[] }) {
  return (
    <p className="px-8 pt-6 text-[15px] leading-[1.5] text-ink-soft">
      From{" "}
      {items.map((s, k) => (
        <span key={s.url}>
          {k ? (k === items.length - 1 ? " and " : ", ") : ""}
          <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            {s.title}
          </a>
        </span>
      ))}
      .
    </p>
  );
}

function useWater(id: string) {
  const space = useSpace(id);
  const checks = useWaterChecks(id);
  const fish = useFish(id);
  const today = useToday();
  return { space, checks, fish, today, loading: space === undefined || !checks || !fish || !today };
}

/** FI09 Feeding: today's food from the water's own temperature. */
export function FishFeed({ id }: { id: string }) {
  const { space, checks, today, loading } = useWater(id);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space || !checks || !today) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  const temp = waterTempNow(checks, today);
  const feed = feedingToday(temp);
  return (
    <div className="pb-10">
      <BackBar href={spaceHref(space)} label={space.name} />
      <div className="flex flex-col gap-2 px-8 pt-2">
        <h1 className="rise font-mincho text-[34px] font-normal leading-[1.15]">{feed.title}</h1>
        <span className="rise text-[16px] text-ink-soft" style={i(1)}>
          {temp === null ? "No water temperature this week" : `The water was ${temp}° at the last check`}
        </span>
      </div>
      <p className="rise px-8 pt-5 font-mincho text-[21px] leading-[1.45]" style={i(2)}>
        {feed.line}
      </p>
      {feed.band === "unknown" ? (
        <div className="rise px-8 pt-5" style={i(3)}>
          <ButtonLink href={spaceHref(space, "check")} variant="primary" className="w-full">
            Add a check
          </ButtonLink>
        </div>
      ) : null}
      <section className="rise flex flex-col px-8 pt-7" style={i(4)} aria-label="By the water's temperature">
        <span className="pb-1 text-[16px] text-ink-soft">By the water&apos;s temperature</span>
        {[
          ["10° and warmer", "Feed what they finish"],
          ["5° to 10°", "A little, less often"],
          ["Below 5°", "No food: they rest"],
        ].map(([t, w]) => (
          <div key={t} className="flex min-h-11 items-center justify-between border-t border-rule text-[16px] last:border-b">
            <span>{t}</span>
            <span className="text-ink-soft">{w}</span>
          </div>
        ))}
      </section>
      <Hitokoto className="rise mx-8 mt-7">Growing fish eat about 1 to 2 grams a day for every 100 grams they weigh. Less is safer than more.</Hitokoto>
      <Sources items={[POND_FEED, FAO_AQUAPONICS]} />
    </div>
  );
}

const WELL = ["Fins spread, tails straight", "Calm, easy swimming", "Hungry, and not shy of you", "No marks, blotches or streaks", "No rubbing against the sides", "Clear, bright eyes"];
const TROUBLE: [string, string][] = [
  ["Gasping at the surface", "They're short of air. Turn on the air pump or fountain now, and don't feed today."],
  ["Not eating, or resting at the bottom", "Check the water's temperature, ammonia and nitrite. Stop feeding until they look right."],
  ["Rubbing, red streaks, clamped fins", "Often the water. Check it, and if ammonia or nitrite is high, swap a quarter of it for rainwater, or tap water left to stand for 2 days."],
];

/** FI11 Looking after them: what well looks like, and what to do when it doesn't. */
export function FishCare({ id }: { id: string }) {
  const { space, loading } = useWater(id);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  return (
    <div className="pb-10">
      <BackBar href={spaceHref(space)} label={space.name} />
      <div className="flex flex-col gap-2 px-8 pt-2">
        <h1 className="rise font-mincho text-[34px] font-normal leading-[1.15]">Looking after them</h1>
        <span className="rise text-[16px] text-ink-soft" style={i(1)}>
          Watch them for a minute when they eat. That&apos;s when you&apos;ll notice a change.
        </span>
      </div>
      <section className="rise flex flex-col px-8 pt-6" style={i(2)} aria-label="Well fish">
        <span className="pb-1 text-[16px] text-ink-soft">Well fish</span>
        {WELL.map((w) => (
          <div key={w} className="flex min-h-11 items-center border-t border-rule text-[17px] last:border-b">
            {w}
          </div>
        ))}
      </section>
      <section className="rise flex flex-col px-8 pt-7" style={i(3)} aria-label="If something's wrong">
        <span className="pb-1 text-[16px] text-ink-soft">If something&apos;s wrong</span>
        {TROUBLE.map(([sign, what]) => (
          <div key={sign} className="flex flex-col gap-1 border-t border-rule py-3 last:border-b">
            <span className="text-[17px]">{sign}</span>
            <span className="text-[16px] text-ink-soft">{what}</span>
          </div>
        ))}
      </section>
      <div className="rise flex flex-col gap-3 px-8 pt-6" style={i(4)}>
        <ButtonLink href={spaceHref(space, "check")} variant="outline" className="w-full">
          Check the water
        </ButtonLink>
      </div>
      <Hitokoto className="rise mx-8 mt-7">Take out any fish that has died the same day, so the water stays clean.</Hitokoto>
      <Sources items={[FAO_AQUAPONICS, RHS_POND]} />
    </div>
  );
}

type End = "died" | "rehomed";

/** FI15 When things end: a fish died, or went to a new home. Never into the wild. */
export function FishEnd({ id }: { id: string }) {
  const { db, session } = useData();
  const router = useRouter();
  const members = useMembers();
  const { space, fish, today, loading } = useWater(id);
  const home = (fish ?? []).filter((f) => f.status === "home");
  const [stockId, setStockId] = useState<string | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space || !today) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  const stock: FishStock | undefined = home.find((f) => f.id === stockId) ?? (home.length === 1 ? home[0] : undefined);
  const n = Math.max(1, Math.min(stock?.count ?? 1, Math.round(Number(count) || 1)));
  const name = (f: FishStock) => fishById(f.fish_id)?.name.toLowerCase() ?? "fish";

  const save = async () => {
    if (!stock || !end) return;
    setBusy(true);
    try {
      const left = stock.count - n;
      await update(db.fish, stock.id, left > 0 ? { count: left } : { count: 0, status: "ended", ended_on: today, end });
      const writer = meOf(members ?? [], session)?.id ?? members?.[0]?.id;
      if (writer)
        await addJournalEntry(db, {
          writer_id: writer,
          written_on: today,
          title: end === "died" ? (n === 1 ? "A fish died" : "Some fish died") : n === 1 ? "A fish went to a new home" : "Some fish went to a new home",
          text: `${n} ${name(stock)} from the ${space.name.toLowerCase()}.`,
          seal: null,
          planting_ids: [],
          space_ids: [space.id],
          photo_ids: [],
          kind: "note",
        });
      router.replace(spaceHref(space));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Column>
      <div className="flex justify-end px-5 pt-2">
        <CloseButton href={spaceHref(space)} />
      </div>
      <div className="flex flex-1 flex-col gap-5 px-8">
        <h1 className="rise font-mincho text-[30px] font-normal">What happened?</h1>
        {home.length > 1 ? (
          <fieldset className="rise flex flex-col gap-2" style={i(1)}>
            <legend className="pb-2 text-[16px] text-ink-soft">Which fish</legend>
            {home.map((f) => (
              <label key={f.id} className={cn("tap flex min-h-14 cursor-pointer items-center justify-between border px-4 text-[17px]", stock?.id === f.id ? "border-2 border-ink" : "border-rule")}>
                <span>
                  {f.count} {name(f)}
                </span>
                <input type="radio" name="fish-stock" className="sr-only" checked={stock?.id === f.id} onChange={() => setStockId(f.id)} />
              </label>
            ))}
          </fieldset>
        ) : null}
        <fieldset className="rise flex flex-col gap-2" style={i(2)}>
          <legend className="sr-only">What happened</legend>
          {(
            [
              ["died", "One or more died", "Take them out today. It happens, even with good care."],
              ["rehomed", "They went to a new home", "To someone with a pond, or a shop or club that takes fish."],
            ] as const
          ).map(([v, label, note]) => (
            <label key={v} className={cn("tap flex min-h-14 cursor-pointer flex-col justify-center gap-0.5 border px-4 py-2", end === v ? "border-2 border-ink" : "border-rule")}>
              <span className="text-[17px]">{label}</span>
              <span className="text-[15px] text-ink-soft">{note}</span>
              <input type="radio" name="fish-end" className="sr-only" checked={end === v} onChange={() => setEnd(v)} />
            </label>
          ))}
        </fieldset>
        {stock && stock.count > 1 ? (
          <div className="rise" style={i(3)}>
            <Field label="How many" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, ""))} />
          </div>
        ) : null}
        <Hitokoto className="rise">Never let fish go into ponds, canals or rivers: they can carry disease and crowd out wild fish.</Hitokoto>
        <span className="text-[15px] text-ink-soft">
          From{" "}
          <a href={EU_IAS.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            the EU invasive species rules
          </a>{" "}
          and{" "}
          <a href={JP_KHV.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            Japan&apos;s carp rules
          </a>
          .
        </span>
      </div>
      <div className="px-8 pb-[34px] pt-6">
        <Button variant="accent" className="w-full" disabled={busy || !stock || !end} onClick={save}>
          Save
        </Button>
      </div>
    </Column>
  );
}

/** FI12 Harvest: what it takes, a quick humane end in four steps (grown-ups only), then the count and the 収 seal. */
export function FishHarvest({ id }: { id: string }) {
  const { db, session } = useData();
  const router = useRouter();
  const members = useMembers();
  const { space, fish, today, loading } = useWater(id);
  const home = (fish ?? []).filter((f) => f.status === "home");
  const [stage, setStage] = useState<"before" | "steps" | "form" | "done">("before");
  const [stockId, setStockId] = useState<string | null>(null);
  const [count, setCount] = useState("1");
  const [who, setWho] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [wasFirst, setWasFirst] = useState(false);
  if (space === null) return <BackBar href="/spaces" label="Spaces" />;
  if (loading || !space || !today || !fish) return <PageLoader back={{ href: "/spaces", label: "Spaces" }} />;
  const stock = home.find((f) => f.id === stockId) ?? home[0];
  if (!stock && stage !== "done") return <BackBar href={spaceHref(space)} label={space.name} />;
  const kind = stock ? fishById(stock.fish_id) : undefined;
  const name = (f: FishStock) => fishById(f.fish_id)?.name.toLowerCase() ?? "fish";
  const n = Math.max(1, Math.min(stock?.count ?? 1, Math.round(Number(count) || 1)));

  if (stage === "steps")
    return <StepView title="A quick, kind end" numerals closeHref={spaceHref(space)} doneLabel="It's done" onDone={() => setStage("form")} steps={[...FISH_HARVEST.steps]} />;

  const save = async () => {
    if (!stock) return;
    setBusy(true);
    try {
      const first = !(fish ?? []).some((f) => f.end === "harvested") && !(await db.journal_entries.toArray()).some((e) => e.seal === "収" && e.space_ids.includes(space.id));
      const left = stock.count - n;
      await update(db.fish, stock.id, left > 0 ? { count: left } : { count: 0, status: "ended", ended_on: today, end: "harvested" });
      const writer = meOf(members ?? [], session)?.id ?? members?.[0]?.id;
      const names = (members ?? []).filter((m) => who.includes(m.id)).map((m) => m.name);
      if (writer)
        await addJournalEntry(db, {
          writer_id: writer,
          written_on: today,
          title: first ? "Our first fish from the pond" : "Fish from the pond",
          text: `${n} ${name(stock)} from the ${space.name.toLowerCase()}${names.length ? `, by ${names.join(" and ")}` : ""}.`,
          seal: first ? "収" : null,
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
          {wasFirst ? <Seal kind="収" size={72} press /> : null}
          <h1 className="font-mincho text-[30px] font-normal">{wasFirst ? "Your first fish from the pond" : "Saved"}</h1>
          <span className="text-[16px] text-ink-soft">Saved to the journal</span>
        </div>
        <div className="px-8 pb-[34px]">
          <Button className="w-full" onClick={() => router.replace(spaceHref(space))}>
            Done
          </Button>
        </div>
      </Column>
    );

  if (stage === "form")
    return (
      <Column>
        <div className="flex justify-end px-5 pt-2">
          <CloseButton href={spaceHref(space)} />
        </div>
        <div className="flex flex-1 flex-col gap-5 px-8">
          <h1 className="rise font-mincho text-[30px] font-normal">How many?</h1>
          {home.length > 1 ? (
            <fieldset className="rise flex flex-col gap-2" style={i(1)}>
              <legend className="pb-2 text-[16px] text-ink-soft">Which fish</legend>
              {home.map((f) => (
                <label key={f.id} className={cn("tap flex min-h-14 cursor-pointer items-center justify-between border px-4 text-[17px]", stock?.id === f.id ? "border-2 border-ink" : "border-rule")}>
                  <span>
                    {f.count} {name(f)}
                  </span>
                  <input type="radio" name="fish-stock" className="sr-only" checked={stock?.id === f.id} onChange={() => setStockId(f.id)} />
                </label>
              ))}
            </fieldset>
          ) : null}
          <div className="rise" style={i(2)}>
            <Field label="How many" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, ""))} />
          </div>
          {members?.length ? (
            <div className="rise" style={i(3)}>
              <Chips legend="Who did it" options={members.filter((m) => m.kind !== "child").map((m) => ({ value: m.id, label: m.name }))} value={who} onChange={setWho} />
            </div>
          ) : null}
        </div>
        <div className="px-8 pb-[34px] pt-6">
          <Button variant="accent" className="w-full" disabled={busy} onClick={save}>
            Save
          </Button>
        </div>
      </Column>
    );

  return (
    <div className="pb-10">
      <BackBar href={spaceHref(space)} label={space.name} />
      <div className="flex flex-col gap-2 px-8 pt-2">
        <h1 className="rise font-mincho text-[34px] font-normal leading-[1.15]">Taking fish for the table</h1>
        <span className="rise text-[16px] text-ink-soft" style={i(1)}>
          {kind?.growth ?? "When they're grown."}
        </span>
      </div>
      <p className="rise px-8 pt-5 font-mincho text-[21px] leading-[1.45]" style={i(2)}>
        A job for a grown-up, done quickly and calmly. Children can help afterwards, with cleaning and cooking.
      </p>
      <section className="rise flex flex-col px-8 pt-6" style={i(3)} aria-label="Have ready">
        <span className="pb-1 text-[16px] text-ink-soft">Have ready</span>
        {FISH_HARVEST.have.map((h) => (
          <div key={h} className="flex min-h-11 items-center border-t border-rule text-[17px] last:border-b">
            {h}
          </div>
        ))}
      </section>
      <div className="rise px-8 pt-6" style={i(4)}>
        <Button variant="accent" className="w-full" onClick={() => setStage("steps")}>
          Show me how
        </Button>
      </div>
      <Hitokoto className="rise mx-8 mt-7">{FISH_HARVEST.never}</Hitokoto>
      <Sources items={[...FISH_HARVEST.sources]} />
    </div>
  );
}
