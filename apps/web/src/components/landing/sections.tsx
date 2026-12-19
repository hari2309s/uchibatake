"use client";

import { cropById, MICROSEASONS, microseasonFor, SEASON_TABLES, seasonFor } from "@uchibatake/content";
import { useMemo, useState } from "react";
import { track } from "@/lib/analytics";
import { useToday } from "@/lib/use-today";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import { MonthBand } from "@/components/ui/month-band";
import { Seal } from "@/components/ui/seal";
import { sowAndPick, YearRing } from "@/components/screens/year-ring";
import { DEMO_AREA, DEMO_GROW } from "@/lib/demo/place";
import { placeOf } from "@uchibatake/core/place-of";
import { DEMO_CROPS, DEMO_DAY, JOBS, OUT, WITH_FRAME } from "./copy";
import { Ring, Shot, h2, lead, section, useSeen } from "./shared";
import { COLANDER, COLD_FRAME, InkDrawing, PLACES, WINDOWSILL } from "./drawings";
import { isoDate, parseIsoDate } from "@uchibatake/core/dates";

/** L02 Wherever you live: five ink drawings, each drawn as it scrolls by. */
export function Where() {
  const places: [string, string, string, keyof typeof PLACES][] = [
    ["Balcony", "A few pots and a rail planter. Tomatoes, herbs, salad.", "a balcony railing with pots", "balcony"],
    ["Windowsill", "Herbs and green onions by the kitchen window.", "a window with a pot on the sill", "windowsill"],
    ["Indoor rack", "Shelves with a light, in soil or in water.", "a small indoor rack with shelves", "rack"],
    ["Backyard", "Open ground for kale, leeks, beans and more.", "rows of plants in a back garden", "backyard"],
    ["Greenhouse", "A lean-to or a small house. A longer season.", "a small lean-to greenhouse", "greenhouse"],
  ];
  return (
    <section id="where" className={cn(section, "flex flex-col gap-11")}>
      <div className="flex max-w-[40em] flex-col gap-3">
        <h2 className={h2}>Wherever you live</h2>
        <p className={lead}>
          Tell it where you&apos;ll grow, how much sun the spot gets, and where you are. It suggests a few gentle plants that can start now.
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-7 gap-y-9">
        {places.map(([name, line, label, kind]) => (
          <figure key={name} className="m-0 flex flex-col gap-3.5">
            <div className="grid aspect-[4/3] place-items-center border-b border-rule">
              <div className="w-[120px]">
                <InkDrawing label={label} viewBox="0 0 120 90" strokes={PLACES[kind]} />
              </div>
            </div>
            <figcaption className="flex flex-col gap-0.5">
              <span className="font-mincho text-[20px]">{name}</span>
              <span className="text-[16px] text-ink-soft">{line}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** L03 Today: tick a job and the 済 seal presses in (the app's ink-press). */
export function Today() {
  const [done, setDone] = useState<Record<number, boolean>>({ 0: true });
  // The first job's seal waits a moment only for its own first press, when the list comes into view.
  const [touched, setTouched] = useState(false);
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [pickRef, pickSeen] = useSeen<HTMLSpanElement>();
  return (
    <section className={cn(section, "flex flex-wrap-reverse items-center gap-x-20 gap-y-14")}>
      <Shot name="kale" alt="A plant's page in the app, the kale by the door: a brush ensō around 'Growing', in the back balcony since September, in its picking season, and when to pick: the outer leaves, from the bottom up.">
        {/* In its picking season: the 収 harvest seal presses in beside it. */}
        <span ref={pickRef} className="absolute -right-[18px] top-[150px]">{pickSeen ? <Seal kind="収" size={52} press heavy delayMs={600} /> : <span className="block h-[52px] w-[52px]" />}</span>
      </Shot>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
        <h2 className={h2}>It tells you what to do today</h2>
        <p className={cn(lead, "max-w-[34em]")}>
          A few small jobs, each with the reason it&apos;s today. Tick one and a 済 seal stamps in. Nothing piles up, and there are no streaks to keep.
        </p>
        <div ref={ref} className="flex flex-col border-t border-rule">
          {JOBS.map(([title, why], i) => (
            <div key={title} className="flex items-start gap-[18px] border-b border-rule py-[18px]">
              <button
                type="button"
                aria-pressed={!!done[i]}
                aria-label={`${done[i] ? "Undo: " : "Mark done: "}${title}`}
                onClick={() => {
                  setTouched(true);
                  setDone((d) => ({ ...d, [i]: !d[i] }));
                }}
                className="tap grid h-12 w-12 flex-none place-items-center"
              >
                {/* The first one presses in when the list comes into view; the others when ticked. */}
                {done[i] ? seen ? <Seal kind="済" size={44} press delayMs={i === 0 && !touched ? 500 : 0} /> : <span className="block h-11 w-11" /> : <Ring open />}
              </button>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-mincho text-[21px] leading-[1.35]">{title}</span>
                <span className="text-[16px] leading-normal text-ink-soft">Why today: {why}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[15px] text-ink-soft">
          Try ticking one. Undo is a tap away.
        </p>
      </div>
    </section>
  );
}

/** L04 Your season: the frost notice, and the app's growing-year ring (it opens when it comes into view). */
export function Season() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const ring = useMemo(() => {
    const place = placeOf({ climate: "temperate", area: DEMO_AREA, grow: DEMO_GROW });
    return { now: microseasonFor(DEMO_DAY).index, ...sowAndPick(DEMO_CROPS, place) };
  }, []);
  // Amsterdam's season on the page's day, from the same table as the app (the Home screenshot shows it too).
  const { season } = seasonFor(SEASON_TABLES.amsterdam, DEMO_DAY);
  return (
    <section id="season" className={cn(section, "flex flex-wrap items-center gap-x-20 gap-y-14")}>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-7">
        <h2 className={h2}>Your season, where you are</h2>
        <p className={cn(lead, "max-w-[34em]")}>
          Seasons come from 30 years of temperatures where you live, so planting dates fit your weather. Japan&apos;s 72 microseasons sit underneath, as a small poem.
        </p>
        <div className="flex flex-col gap-1.5 border-y border-rule py-[22px]">
          <span className="text-[15px] text-ink-soft">Amsterdam, this week</span>
          <span className="font-mincho text-[clamp(26px,2.6vw,32px)] leading-[1.25]">
            {season.name} · {season.poem}
          </span>
          <span className="font-mincho text-[17px] text-ink-soft">In Japan: {MICROSEASONS[ring.now].english.replace(/^./, (c) => c.toLowerCase())}</span>
        </div>
        <div className="flex items-start gap-[22px]">
          <span data-spread="" aria-hidden className="font-mincho text-[76px] leading-none">
            霜
          </span>
          <div className="flex min-w-0 flex-col gap-1.5 pt-1.5">
            <span className="font-mincho text-[22px] leading-[1.3]">Frost tonight, about −1° by 5 am</span>
            <span className="text-[16px] leading-[1.55] text-ink-soft">Fleece over the lamb&apos;s lettuce before dark. The kale will be fine, and sweeter for it.</span>
            <span className="text-[15px] text-ink-soft">From the live forecast for De Pijp</span>
          </div>
        </div>
      </div>
      {/* The app's own growing-year ring, live (not a picture): tap a microseason or use the arrows. */}
      <figure role="group" aria-label={`The growing year, as in the app: Amsterdam's seasons around the outside, Japan's 72 microseasons as fine ticks within, today marked in ${season.name.toLowerCase()}. Tap a microseason or use the arrows.`} className="m-0 mx-auto flex w-[320px] max-w-full flex-none flex-col gap-1">
        <div ref={ref} className="min-h-[560px]">
          {seen ? <YearRing now={ring.now} table={SEASON_TABLES.amsterdam} sow={ring.sow} pick={ring.pick} inset="mx-1" /> : null}
        </div>
      </figure>
    </section>
  );
}

/** L05 Grow all year: the app's month band, drawing January to December when it comes into view. */
export function GrowAllYear() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <section className={cn(section, "flex flex-col gap-9")}>
      <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-8">
        <div className="flex max-w-[34em] flex-[1_1_320px] flex-col gap-3">
          <h2 className={h2}>Grow all year</h2>
          <p className={lead}>A cold frame, some fleece or a warm wall turns a short season into a long one. It shows the months you gain. With Field+ or Offline.</p>
          <p className="pt-2 text-[17px] text-pretty">
            About three more months of salads and greens.
            <span className="block pt-1 text-[15px] text-ink-soft">From: RHS: cold frames</span>
          </p>
        </div>
        <div className="w-full max-w-[320px]">
          <InkDrawing label="a cold frame on a frosty night, its lid propped open, lettuces inside and a moon" viewBox="0 0 300 200" strokes={COLD_FRAME} />
        </div>
      </div>
      <div ref={ref} className="min-h-[150px] border-y border-rule py-7">
        {seen ? <MonthBand outside={OUT} sheltered={WITH_FRAME} now={10} outsideLabel="Outside, as it is" shelteredLabel="With a cold frame" /> : null}
      </div>
    </section>
  );
}

/** L06 The whole family: Noor's simple view with the seal she pressed, and everyone's jobs. */
export function Family() {
  const people = [
    { mark: { kind: "initial" as const, letter: "I" }, name: "Ida", job: "Keeps the seed box, and the seeds she saves" },
    { mark: { kind: "leaf" as const }, name: "Mira, 9", job: "Snail check on the balcony" },
    { mark: { kind: "bean" as const }, name: "Jules, 6", job: "Waters the windowsill" },
    { mark: { kind: "sprout" as const }, name: "Noor, 3", job: "Reads the thermometer to a grown-up, and stamps her own seal" },
  ];
  return (
    <section id="family" className={cn(section, "flex flex-wrap-reverse items-center gap-x-20 gap-y-14")}>
      <Shot name="noor" alt="Noor's view in the app: her sprout mark, 'Hi, Noor', her jobs for today in big words, and the 済 seal she pressed herself after reading the back balcony thermometer." />
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
        <h2 className={h2}>The whole family</h2>
        <p className={cn(lead, "max-w-[34em]")}>
          Everyone gets a mark and a few small jobs. Children get big words and a seal to press themselves. Sharing between phones comes with Field+, or with Offline at home.
        </p>
        <div className="flex flex-col border-t border-rule">
          {people.map((p) => (
            <div key={p.name} className="flex items-center gap-4 border-b border-rule py-3.5">
              <Avatar mark={p.mark} size={44} />
              <span className="flex min-w-0 flex-col leading-[1.4]">
                <span className="font-mincho text-[19px]">{p.name}</span>
                <span className="text-[16px] text-ink-soft">{p.job}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** An all-day calendar event (RFC 5545) for the visitor's own calendar app: nothing is sent anywhere. */
function calendarFile(on: string, url: string): Blob {
  const day = on.replaceAll("-", "");
  const next = parseIsoDate(on);
  next.setDate(next.getDate() + 1);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Uchibatake//Reminder//EN",
    "BEGIN:VEVENT",
    `UID:${day}-${Math.random().toString(36).slice(2)}@uchibatake`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${isoDate(next).replaceAll("-", "")}`,
    "SUMMARY:Have a look at Uchibatake",
    `DESCRIPTION:See what can start where you live: ${url}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
}

/** For visitors with nothing growing (often in winter): what starting now means, or a reminder in their own calendar. */
export function NotGrowingYet() {
  // Today is known only after hydration (the page is prerendered). Default: the next 1 March.
  const today = useToday();
  const [picked, setPicked] = useState("");
  const [added, setAdded] = useState(false);
  const tomorrow = useMemo(() => {
    if (!today) return undefined;
    const d = parseIsoDate(today);
    d.setDate(d.getDate() + 1);
    return isoDate(d);
  }, [today]);
  const on = picked || (today ? `${Number(today.slice(0, 4)) + (today.slice(5) < "03-01" ? 0 : 1)}-03-01` : "");
  const add = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(calendarFile(on, `${window.location.origin}/`));
    a.download = "uchibatake-reminder.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setAdded(true);
    track("landing_cta", { cta: "calendar_reminder" });
  };
  return (
    <section className={cn(section, "flex flex-wrap gap-x-20 gap-y-9")}>
      <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
        <h2 className={h2}>Nothing growing yet?</h2>
        <p className={cn(lead, "max-w-[34em]")}>Winter is a fine time to begin. It says what can start now, and puts a reminder in the app for anything that has to wait.</p>
        <div className="w-full max-w-[300px] pt-2">
          <InkDrawing label="a pot with a seedling on a windowsill at night, a seed packet beside it" viewBox="0 0 280 200" strokes={WINDOWSILL} />
        </div>
      </div>
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 border-t border-rule pt-6">
        <p className="body-copy">Not ready to start? Put a day in your own calendar to look again.</p>
        <label className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[17px]">
          <span>Remind me on</span>
          <input type="date" min={tomorrow} value={on} onChange={(e) => {
              if (e.target.value) setPicked(e.target.value);
              setAdded(false);
            }} className="h-11 border-b-[1.5px] border-ink bg-transparent font-mincho text-[18px] text-ink" />
        </label>
        <button type="button" onClick={add} disabled={!on} className="tap flex min-h-11 items-center self-start rounded-[3px] border border-ink px-4 text-[17px]">
          Add to my calendar
        </button>
        <p className="text-[16px] text-ink-soft" aria-live="polite">
          {added ? "Opened in your calendar app, or saved with your downloads." : "The day stays with you: it's a small file for your own calendar app."}
        </p>
      </div>
    </section>
  );
}

/**
 * The kitchen list (K01–K10): one family list that knows what's ready at home. Told in prose beside a
 * colander drawn as it scrolls by, with K01's own privacy line set large (no list of bold lines here).
 */
export function KitchenList() {
  return (
    <section id="kitchen" className={cn(section, "grid items-center gap-x-20 gap-y-10 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
      <div className="flex flex-col gap-5">
        <h2 className={h2}>The kitchen list</h2>
        <p className={cn(lead, "max-w-[34em]")}>
          One shopping list for the whole family. When something on it is ready at home, it moves to &ldquo;From your field this week&rdquo;, and you pick it instead of buying it.
        </p>
        <p className="max-w-[34em] body-copy">
          A child can pick it as today&apos;s job, drawn for those too young to read. Lots of courgettes? They leave the shop list for the week, with recipes and how to freeze them. And basil on the list again and again may come back as something you could grow.
        </p>
        <blockquote className="m-0 max-w-[24em] pt-3 font-mincho text-[clamp(22px,2.2vw,28px)] leading-[1.45] text-balance">
          Your list stays on your phones and is shared only with your family. We don&apos;t know what you buy, and no shop does either.
        </blockquote>
      </div>
      <div className="mx-auto w-full max-w-[340px]">
        <InkDrawing label="a colander of chives, kale and a tomato, a courgette across its rim" viewBox="0 0 300 210" strokes={COLANDER} />
      </div>
    </section>
  );
}

/** The plant photo check, with the family's own AI key; beside it, the app's real answer for kale from the curated list. */
export function PhotoCheck() {
  // The screenshot's words for screen readers, from the same curated kale problem the app answers with.
  const likely = cropById("kale")!.problems!.find((p) => p.id === "caterpillars")!;
  const alt = `The app's answer for kale with holes in its leaves: most likely ${likely.name.toLowerCase()}. ${likely.signs} Try these in order, gentlest first: ${likely.fixes.join(" ")}`;
  return (
    <section id="photo-check" className={cn(section, "flex flex-wrap items-center gap-x-20 gap-y-14")}>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
        <h2 className={h2}>Something looks wrong?</h2>
        <p className={cn(lead, "max-w-[34em]")}>
          Take a photo of the leaf. An AI you choose picks from the problems we&apos;ve checked for that plant, and you get the gentlest fix first. The words and fixes you read are ours, not the model&apos;s.
        </p>
        <p className="max-w-[34em] body-copy">
          Your key and your photo go from your phone straight to that AI (OpenRouter, OpenAI, Anthropic, Google Gemini, Groq, or Ollama on your own computer), never through us. No key? Tap what you see instead, and the same list narrows down. It&apos;s in every plan.
        </p>
      </div>
      <Shot name="check" alt={alt} />
    </section>
  );
}
