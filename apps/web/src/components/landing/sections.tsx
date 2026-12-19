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
import { isoDate, parseIsoDate } from "@uchibatake/core/dates";

/** L02 Wherever you live: five ink drawings. */
export function Where() {
  const g = { fill: "none", stroke: "var(--ink)", strokeWidth: 1.6, strokeLinecap: "round" as const };
  const places: [string, string, string, React.ReactNode][] = [
    ["Balcony", "A few pots and a rail planter. Tomatoes, herbs, salad.", "Ink drawing of a balcony railing with pots", <g key="b" {...g}><line x1="10" y1="40" x2="110" y2="40" /><line x1="10" y1="80" x2="110" y2="80" /><line x1="25" y1="40" x2="25" y2="80" /><line x1="45" y1="40" x2="45" y2="80" /><line x1="65" y1="40" x2="65" y2="80" /><line x1="85" y1="40" x2="85" y2="80" /><rect x="30" y="26" width="18" height="14" /><rect x="70" y="24" width="20" height="16" /><path d="M39 26 C36 16 32 14 30 12 M39 26 C42 16 46 14 48 12" /><path d="M80 24 C80 16 76 12 74 10 M80 24 C82 14 86 12 88 10" /></g>],
    ["Windowsill", "Herbs and green onions by the kitchen window.", "Ink drawing of a window with a pot on the sill", <g key="w" {...g}><rect x="22" y="8" width="76" height="60" /><line x1="60" y1="8" x2="60" y2="68" /><line x1="22" y1="38" x2="98" y2="38" /><line x1="12" y1="72" x2="108" y2="72" /><rect x="48" y="56" width="22" height="16" /><path d="M59 56 C56 46 52 44 50 42 M59 56 C62 46 66 44 68 42" /></g>],
    ["Indoor rack", "Shelves with a light, in soil or in water.", "Ink drawing of a small indoor rack with shelves", <g key="r" {...g}><line x1="30" y1="6" x2="30" y2="84" /><line x1="90" y1="6" x2="90" y2="84" /><line x1="30" y1="28" x2="90" y2="28" /><line x1="30" y1="52" x2="90" y2="52" /><line x1="30" y1="76" x2="90" y2="76" /><path d="M42 28 C42 20 46 18 48 16 M60 28 C60 20 64 18 66 16 M78 28 C78 20 82 18 84 16" /><path d="M44 52 C44 44 48 42 50 40 M64 52 C64 44 68 42 70 40" /></g>],
    ["Backyard", "Open ground for kale, leeks, beans and more.", "Ink drawing of rows of plants in a back garden", <g key="y" {...g}><line x1="8" y1="70" x2="112" y2="70" /><path d="M24 70 C24 56 18 50 14 48 M24 70 C24 56 30 50 34 48" /><path d="M54 70 C54 50 46 44 42 42 M54 70 C54 50 62 44 66 42" /><path d="M86 70 C86 56 80 50 76 48 M86 70 C86 56 92 50 96 48" /><line x1="8" y1="80" x2="112" y2="80" strokeDasharray="2 6" /></g>],
    ["Greenhouse", "A lean-to or a small house. A longer season.", "Ink drawing of a small lean-to greenhouse", <g key="g" {...g}><polyline points="20,80 20,40 90,16 100,16 100,80" /><line x1="12" y1="80" x2="108" y2="80" /><line x1="45" y1="32" x2="45" y2="80" /><line x1="70" y1="23" x2="70" y2="80" /><line x1="20" y1="56" x2="100" y2="56" /></g>],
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
        {places.map(([name, line, label, drawing]) => (
          <figure key={name} className="m-0 flex flex-col gap-3.5">
            <div className="grid aspect-[4/3] place-items-center border-b border-rule">
              <svg width="120" height="90" viewBox="0 0 120 90" role="img" aria-label={label}>
                {drawing}
              </svg>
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
        <span ref={pickRef} className="absolute -right-[18px] top-[150px]">{pickSeen ? <Seal kind="収" size={52} press delayMs={600} /> : <span className="block h-[52px] w-[52px]" />}</span>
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
          Your seasons are worked out from 30 years of temperatures where you live, so planting dates fit your weather, not a calendar from somewhere else. Japan&apos;s 72 microseasons sit underneath, as a small poem.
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
      <div className="flex max-w-[42em] flex-col gap-3">
        <h2 className={h2}>Grow all year</h2>
        <p className={lead}>
          A little shelter turns a short season into a long one. Tell it what you have, a cold frame, fleece, a warm wall, and it shows the months you gain. It comes with Field+ and Offline.
        </p>
      </div>
      <div ref={ref} className="min-h-[150px] border-y border-rule py-7">
        {seen ? <MonthBand outside={OUT} sheltered={WITH_FRAME} now={10} outsideLabel="Outside, as it is" shelteredLabel="With a cold frame" /> : null}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-12 gap-y-5">
        <p className="text-[17px] text-pretty">
          About three more months of salads and greens.
          <span className="block pt-1 text-[15px] text-ink-soft">From: RHS: cold frames</span>
        </p>
        <p className="text-[17px] text-pretty">
          Sensors are optional. Everything works without them.
          <span className="block pt-1 text-[16px] text-ink-soft">If you have one, connect it through Home Assistant or by Bluetooth, and its readings join the notices.</span>
        </p>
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
          Everyone gets a mark and a few small jobs. Children have a simple view with big words and a seal they press themselves. Sharing between phones comes with Field+, or with Offline at home.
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
        <p className={cn(lead, "max-w-[34em]")}>
          Winter is a fine time to begin. Tell it about your windowsill, balcony or garden, and it says what can start now where you live, and when the rest can. Anything that has to wait gets a reminder in the app for the day it can start.
        </p>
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
 * The kitchen list (K01–K10): one family list that knows what's ready at home. Told in prose, with K01's own
 * privacy line set large beside it (no list of bold lines here).
 */
export function KitchenList() {
  return (
    <section id="kitchen" className={cn(section, "grid items-end gap-x-20 gap-y-10 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
      <div className="flex flex-col gap-5">
        <h2 className={h2}>The kitchen list</h2>
        <p className={cn(lead, "max-w-[34em]")}>
          One shopping list for the whole family. When something on it is ready at home, it moves to &ldquo;From your field this week&rdquo;, and you pick it instead of buying it.
        </p>
        <p className="max-w-[34em] body-copy">
          Give it to a child as today&apos;s job, drawn for those too young to read; when they stamp it 済, it&apos;s off the list. Lots of courgettes this week? Say so, and they leave the shop list for the week, with recipes that use them and how to freeze them. And if basil keeps going on the list, it may suggest growing your own, and which of your spaces suits it.
        </p>
      </div>
      <blockquote className="m-0 font-mincho text-[clamp(24px,2.4vw,30px)] leading-[1.45] text-balance">
        Your list stays on your phones and is shared only with your family. We don&apos;t know what you buy, and no shop does either.
      </blockquote>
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
          Take a photo of the leaf. An AI model compares it with the problems we&apos;ve checked for that plant, and you get the gentlest fixes first. You bring your own key, so we run no AI and never see your photo. It&apos;s in every plan.
        </p>
        <ul className="m-0 flex list-none flex-col border-t border-rule p-0">
          {[
            ["It only picks from a checked list.", "The model chooses among the problems we've sourced for that plant. The words and fixes you read are ours, never the model's."],
            ["Your AI, your choice.", "A key from OpenRouter, OpenAI, Anthropic, Google Gemini or Groq, or a model on your own computer. The photo goes straight there from your phone, and the key stays on it."],
            ["No key? It still helps.", "Tap what you see, holes, yellow leaves, spots, and the same list narrows down on your phone."],
          ].map(([t, d]) => (
            <li key={t} className="flex flex-col gap-0.5 border-b border-rule py-4">
              <span className="font-mincho text-[20px]">{t}</span>
              <span className="text-[16px] text-ink-soft">{d}</span>
            </li>
          ))}
        </ul>
      </div>
      <Shot name="check" alt={alt} />
    </section>
  );
}
