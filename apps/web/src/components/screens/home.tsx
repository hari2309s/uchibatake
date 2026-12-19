"use client";

import { MonthsCard } from "@/components/grow/months-card";
import { SensorNotices } from "./sensor-views";
import { PageLoader } from "@/components/ui/page-loader";
import { fishById, regionOf } from "@uchibatake/content";
import { fishLine, waterLine } from "@uchibatake/core/fish";
import { placeOf } from "@/lib/place-climate";
import Link from "next/link";
import { TodayList } from "@/components/app/today-list";
import { WeatherRow } from "./weather-row";
import { recipeForThisWeek } from "./recipe";
import { ButtonLink } from "@/components/ui/button";
import { Enso } from "@/components/ui/enso";
import { NoticeRow } from "@/components/ui/notice";
import { useFish, useHousehold, usePlantings, useSettings, useSpaces } from "@/lib/data/hooks";
import { useList } from "@/components/kitchen/list";
import { growthStatus, readyWords } from "@uchibatake/core/growth";
import { isIndoors, spaceLine } from "@uchibatake/core/space-words";
import { useToday } from "@/lib/use-today";
import { useStandingNotice, useStandingTasks } from "@/lib/forecast-context";
import { capitalise, listWords, numberWord } from "@uchibatake/core/words";
import { plantName, PlantCell, Section, SeasonHeader } from "./parts";

/** "Two things to do before dark", "One thing…", "All done". */
function thingsLeft(n: number): string {
  if (n === 0) return "All done";
  return `${capitalise(numberWord(n))} ${n === 1 ? "thing" : "things"} to do before dark`;
}

/** 02 Home: the season, today's small things, the spaces, what's ready soon. */
export function Home() {
  const today = useToday();
  const household = useHousehold();
  const settings = useSettings();
  const spaces = useSpaces();
  const fish = useFish();
  const plantings = usePlantings();
  // Notices and their fleece job only while the newest forecast still says so: never "Frost tonight" beside "No frost this week".
  const tasks = useStandingTasks(today ?? "");
  const notice = useStandingNotice(today);
  const kitchen = useList();
  if (!today || !household || !plantings) return <PageLoader />;
  // What the list shows under From the shop (not what the field has ready, nor what's in the bag).
  const toBuy = kitchen && !kitchen.locked ? kitchen.view.shop.length : 0;

  const growing = (plantings ?? []).filter((p) => p.status === "growing");
  const open = tasks?.filter((t) => !t.done_at).length ?? 0;
  const tableFor = spaces ? recipeForThisWeek(plantings, spaces, today, placeOf(household), household.diet, regionOf(household.country)) : null;
  const table = tableFor?.recipe ?? null;
  const ready = growing
    .map((p) => ({ p, g: growthStatus(p, today, { indoors: isIndoors(spaces?.find((s) => s.id === p.space_id)), place: placeOf(household) }) }))
    .filter((x) => x.g.readyInDays !== null && x.g.readyInDays <= 42)
    .sort((a, b) => a.g.readyInDays! - b.g.readyInDays!)
    .slice(0, 6);

  return (
    <div className="pb-6">
      <Link href="/year" className="tap block">
        <SeasonHeader household={household} settings={settings} today={today} />
      </Link>
      {/* The ring above opens it too; this says so plainly. */}
      <div className="rise px-8 pt-1" style={{ "--i": 1 } as React.CSSProperties}>
        <Link href="/year" className="tap inline-flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
          The growing year ›
        </Link>
      </div>
      <WeatherRow today={today} />

      {notice ? (
        <div className="rise mx-8 mt-7" style={{ "--i": 1 } as React.CSSProperties}>
          <NoticeRow kind={notice.kind} title={notice.kind === "frost" ? "Frost tonight" : notice.kind === "heat" ? "Hot today" : "Heavy rain"} detail={thingsLeft(notice.checklist.filter((c) => !c.done_at).length)} href={`/notice/${notice.id}`} />
        </div>
      ) : null}

      <SensorNotices />

      {tasks?.length || growing.length ? (
        <Section title="Today" aside={open ? (open === 1 ? "One small thing" : open >= 6 ? `${capitalise(numberWord(open))} things, no rush` : "A few small things") : "All done"} i={2}>
          <TodayList day={today} />
        </Section>
      ) : null}

      {plantings.length === 0 ? (
        // 15a: the first day. An open ensō that hasn't started closing, and one thing to do.
        <section className="rise flex flex-col items-center gap-5 px-8 pt-12 text-center" style={{ "--i": 3 } as React.CSSProperties} aria-label="Your field is waiting">
          <Enso value={6} size={120} />
          <h2 className="font-mincho text-[30px] font-normal">Your field is waiting</h2>
          <p className="max-w-[300px] body-copy">Start with one plant. We&apos;ll suggest one that suits the season and your space.</p>
          <div className="flex w-full flex-col gap-2.5 pt-2">
            <ButtonLink href="/add">Add your first plant</ButtonLink>
            {spaces?.length ? null : (
              <ButtonLink href="/spaces/new" variant="quiet">
                Set up a space first
              </ButtonLink>
            )}
          </div>
        </section>
      ) : spaces?.length ? (
        <Section title="My spaces" aside="See all" href="/spaces" i={3}>
          <div className="flex flex-col gap-3.5 pt-1">
            {spaces.map((s, si) => {
              const here = growing.filter((p) => p.space_id === s.id);
              return (
                <div key={s.id} className="rise flex flex-col gap-[18px] border border-rule bg-card p-5" style={{ "--i": si } as React.CSSProperties}>
                  <Link href={`/spaces/${s.id}`} className="tap flex items-baseline justify-between gap-3">
                    <span className="font-mincho text-[21px]">{s.name}</span>
                    <span className="text-right text-[16px] text-ink-soft">{s.type === "water" ? waterLine(s) : spaceLine(s)}</span>
                  </Link>
                  {here.length ? (
                    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                      {here.map((p, k) => (
                        <PlantCell key={p.id} p={p} today={today} compact indoors={isIndoors(s)} i={k + 1} />
                      ))}
                    </div>
                  ) : (
                    <span className="text-[16px] text-ink-soft">{s.type === "water" ? (fishLine(fish ?? [], s.id, (id) => fishById(id)?.name) ?? "No fish here yet.") : "Nothing growing here yet."}</span>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      ) : (
        <Section title="My spaces" i={3}>
          <p className="pt-2 text-[16px] text-ink-soft">A windowsill is enough to begin.</p>
        </Section>
      )}

      <MonthsCard />
      {table ? (
        <section aria-label="For the table this week" className="rise px-8 pt-11" style={{ "--i": 5 } as React.CSSProperties}>
          <Link href={`/recipes/${table.id}`} className="tap flex flex-col gap-3.5">
            <span className="text-[15px] uppercase tracking-[.16em] text-ink-soft">For the table this week</span>
            <span className="font-mincho text-[26px]">{table.name}</span>
            <span className="body-copy">{table.line}</span>
            <span className="text-[16px] text-ink-soft">Ready from your field: {listWords(tableFor!.ready)}.</span>
            {table.mottainai ? <span className="text-[16px] leading-[1.55] text-ink-soft">Mottainai: {table.mottainai.charAt(0).toLowerCase() + table.mottainai.slice(1)}</span> : null}
          </Link>
          <Link href="/recipes" className="tap mt-2 inline-flex min-h-11 items-center text-[16px] font-medium underline underline-offset-4">
            All recipes
          </Link>
        </section>
      ) : (
        <div className="rise px-8 pt-9" style={{ "--i": 5 } as React.CSSProperties}>
          <Link href="/recipes" className="tap inline-flex min-h-11 items-center text-[16px] font-medium underline underline-offset-4">
            Recipes for what you grow
          </Link>
        </div>
      )}

      <div className="rise px-8 pt-3" style={{ "--i": 5 } as React.CSSProperties}>
        <Link href="/list" className="tap flex min-h-11 flex-col justify-center">
          <span className="text-[16px] font-medium underline underline-offset-4">Kitchen list</span>
          {toBuy ? <span className="text-[16px] text-ink-soft">{toBuy === 1 ? "One thing to buy" : `${capitalise(numberWord(toBuy))} things to buy`}</span> : null}
        </Link>
      </div>

      {ready.length ? (
        <Section title="Ready soon" i={4}>
          <ul className="pt-3">
            {ready.map(({ p, g }, i) => (
              <li key={p.id} className="rise border-t border-rule last:border-b" style={{ "--i": i } as React.CSSProperties}>
                <Link href={`/plants/${p.id}`} className="tap flex items-baseline justify-between py-3.5">
                  <span className="text-[17px]">{plantName(p)}</span>
                  <span className="font-mincho text-[22px]">{readyWords(g.readyInDays!)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
