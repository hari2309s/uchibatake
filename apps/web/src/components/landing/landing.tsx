"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@/components/ui/cn";
import { Seal } from "@/components/ui/seal";
import { setTheme } from "@/lib/theme";
import { setMode, track } from "@/lib/analytics";
import { ConsentNote } from "@/components/app/consent-note";
import { Faq, Pricing } from "./pricing";
import { Family, GrowAllYear, KitchenList, NotGrowingYet, PhotoCheck, Season, Today, Where } from "./sections";
import { DemoLink, Logo, Phone, Ring, h2, rise, section, useDark, useReveal, useSeen } from "./shared";
import { YourTown } from "./town";

/*
 * The marketing page (Uchibatake-Landing, L00–L12). Its own page: the app
 * stays at "/", and every way in leads there. Motion is the app's own: the
 * ink-press seals, the growing-year ring and the month band play when they
 * scroll into view (each mounts then, so its opening animation starts there);
 * text rises, ensō strokes draw. Paying is not open yet: those buttons are
 * disabled until payments are.
 */

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  const dark = useDark();
  const [heroRef, heroSeen] = useSeen<HTMLSpanElement>();
  useEffect(() => setMode("site"), []);
  return (
    <div ref={root} className="relative min-h-dvh overflow-x-clip">
      <header className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-7 gap-y-3 border-b border-rule px-[clamp(20px,4vw,48px)] py-[18px]">
        <a href="#top" className="flex min-h-11 items-center gap-3 no-underline">
          <Logo />
          <span className="flex flex-col leading-[1.15]">
            <span className="font-mincho text-[20px] font-bold" lang="ja">
              うちばたけ
            </span>
            <span className="text-[15px] tracking-[.06em] text-ink-soft">Uchibatake</span>
          </span>
        </a>
        <nav aria-label="Main" className="flex flex-wrap gap-x-[22px] gap-y-1 text-[16px]">
          {[
            ["#your-town", "Your town"],
            ["#where", "Where you grow"],
            ["#season", "Seasons"],
            ["#family", "Family"],
            ["#pricing", "Pricing"],
            ["#faq", "Questions"],
          ].map(([h, t]) => (
            <a key={h} href={h} className="flex min-h-11 items-center">
              {t}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2.5">
          <button type="button" aria-pressed={dark} onClick={() => setTheme(dark ? "light" : "dark")} className="tap flex min-h-11 items-center gap-2 rounded-[3px] border border-rule px-3.5 text-[16px]">
            <span aria-hidden className="h-3.5 w-3.5 rounded-full border-[1.5px] border-ink" style={{ background: "linear-gradient(90deg,var(--ink) 50%,transparent 50%)" }} />
            {dark ? "Washi" : "Night washi"}
          </button>
          <Link href="/" onClick={() => track("landing_cta", { cta: "header" })} className="tap flex min-h-11 items-center rounded-[3px] border border-ink px-4 text-[16px] no-underline">
            Try it free
          </Link>
        </div>
      </header>

      <main id="top">
        {/* L01 Hero */}
        <section className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-[72px] gap-y-14 px-[clamp(20px,4vw,48px)] pb-[clamp(56px,8vw,120px)] pt-[clamp(48px,8vw,112px)]">
          <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-7">
            <h1 {...rise(0)} className="font-mincho text-[clamp(40px,5.6vw,72px)] font-medium leading-[1.12] tracking-[-.01em] text-balance">
              Grow a little food for the people you love.
            </h1>
            <p {...rise(1)} className="max-w-[34em] text-[clamp(18px,1.6vw,21px)] leading-[1.6] text-ink-soft text-pretty">
              A balcony, a windowsill or a back garden is enough. Uchibatake tells you what can start now where you are, and the few small things to do today.
            </p>
            <div {...rise(2)} className="flex flex-wrap items-center gap-x-[26px] gap-y-3.5">
              <Link href="/" onClick={() => track("landing_cta", { cta: "hero" })} className="tap flex min-h-[52px] items-center rounded-[3px] bg-shu px-[26px] text-[18px] font-medium text-on-ink no-underline">
                Try it free for 14 days
              </Link>
              <DemoLink />
            </div>
            <p {...rise(3)} className="text-[15px] text-ink-soft">
              No card needed. The demo needs no sign-up.
            </p>
          </div>
          <div className="contents">
            <Phone label="The app's Home screen for Sam and Rosie's field in De Pijp: deep winter, still, cold air; three small jobs today; kale ready to pick." className="gap-4 pb-3.5">
              <div className="flex justify-between text-[15px] text-ink-soft">
                <span>9:41</span>
                <span>De Pijp</span>
              </div>
              <div className="flex flex-col gap-1 pt-1.5">
                <span className="text-[15px] text-ink-soft">Good morning, Sam and Rosie</span>
                <span className="font-mincho text-[25px] leading-[1.25]">Deep winter · still, cold air</span>
                <span className="font-mincho text-[15px] leading-[1.45] text-ink-soft">In Japan: wheat sprouts under snow</span>
              </div>
              <div className="border-t border-rule pt-3 text-[15px] leading-normal">1° and still. A clear night ahead, so frost is likely by morning.</div>
              <div className="flex flex-col border-t border-rule">
                <span className="pb-1 pt-2.5 text-[15px] text-ink-soft">Today</span>
                <div className="flex min-h-11 items-center gap-3 border-b border-rule text-[16px]">
                  <Seal kind="済" size={26} tilt={false} />
                  <span className="text-ink-soft">Water the windowsill basil</span>
                </div>
                <div className="flex min-h-11 items-center gap-3 border-b border-rule text-[16px]">
                  <Ring />
                  Fleece over the lamb&apos;s lettuce
                </div>
                <div className="flex min-h-11 items-center gap-3 text-[16px]">
                  <Ring />
                  Pick kale for tonight
                </div>
              </div>
              <div className="flex items-center gap-3.5 border border-rule bg-card px-3.5 py-3">
                <svg width="56" height="56" viewBox="0 0 100 100" aria-hidden className="ink">
                  <path data-draw="" pathLength={1} style={{ "--delay": "200ms" } as React.CSSProperties} d="M56 10 A40 40 0 1 1 30 16" fill="none" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" />
                </svg>
                <span className="flex flex-col leading-[1.35]">
                  <span className="font-mincho text-[18px]">Kale</span>
                  <span className="text-[15px] text-ink-soft">Back garden · ready to pick</span>
                </span>
              </div>
              <div className="flex justify-between border-t border-rule pt-2.5 text-[15px] text-ink-soft">
                <span className="text-ink">Home</span>
                <span>Spaces</span>
                <span>+</span>
                <span>Journal</span>
                <span>Profile</span>
              </div>
              <span ref={heroRef} className="absolute -right-[18px] top-[96px]">{heroSeen ? <Seal kind="収" size={52} press delayMs={900} /> : <span className="block h-[52px] w-[52px]" />}</span>
            </Phone>
          </div>
        </section>

        <YourTown />
        <Where />
        <Today />
        <Season />
        <NotGrowingYet />
        <GrowAllYear />
        <Family />
        <KitchenList />
        <PhotoCheck />

        {/* L07 Fish */}
        <section className="mx-auto max-w-[1280px] border-t border-rule px-[clamp(20px,4vw,48px)] py-[clamp(40px,5vw,72px)]">
          <div {...rise(0)} className="mx-auto flex max-w-[760px] flex-wrap items-center gap-x-9 gap-y-5 border border-rule bg-card p-[clamp(24px,4vw,40px)]">
            <svg width="96" height="64" viewBox="0 0 96 64" role="img" aria-label="Ink drawing of a tub of water with a fish" className="flex-none">
              <g fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeLinecap="round">
                <path d="M8 20 L14 58 L82 58 L88 20" />
                <line x1="4" y1="20" x2="92" y2="20" />
                <path d="M30 40 C38 32 52 32 58 40 C52 48 38 48 30 40 Z" />
                <path d="M58 40 L66 34 L66 46 Z" />
                <path d="M18 28 C24 26 28 30 34 28" strokeDasharray="2 4" />
              </g>
            </svg>
            <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2">
              <span className="text-[15px] tracking-[.06em] text-ink-soft">Field+ · Offline</span>
              <h2 className="font-mincho text-[28px] font-medium leading-[1.25]">Fish, in a pond or a tub</h2>
              <p className="text-[17px] text-ink-soft text-pretty">Raising a few fish to eat, with plants on top if you like. It starts with whether it&apos;s allowed where you live and which fish suit it, then getting the water ready, feeding by its temperature, and winter. Honest about the amount: a tub gives a few meals a year, a pond a little more.</p>
            </div>
          </div>
        </section>

        {/* L08 Your field stays yours */}
        <section className={cn(section, "flex flex-wrap gap-x-20 gap-y-9")}>
          <div className="flex flex-[1_1_300px] flex-col gap-5">
            <h2 {...rise(0)} className={h2}>
              Your field stays yours
            </h2>
            <p {...rise(1)} className="max-w-[30em] body-copy">
              Your field lives on your phone, and works with no signal at the bottom of the garden. We built it this way after Ink &amp; Switch&apos;s essay,{" "}
              <a href="https://www.inkandswitch.com/essay/local-first/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                Local-first software: You own your data, in spite of the cloud
              </a>
              .
            </p>
          </div>
          <ul className="m-0 flex min-w-0 flex-[2_1_460px] list-none flex-col border-t border-rule p-0">
            {[
              ["It lives on your phone.", "Your spaces, plants and journal are kept on the device."],
              ["Sharing is your choice.", "Nothing leaves your phone for the family until you turn sharing on."],
              ["Take it all with you.", "Export everything as a ZIP, any time."],
              ["No ads. Nothing sold.", "You pay for the app, and that's the whole arrangement."],
            ].map(([t, d], i) => (
              <li key={t} {...rise(i)} className="flex flex-col gap-0.5 border-b border-rule py-5">
                <span className="font-mincho text-[21px]">{t}</span>
                <span className="text-[16px] text-ink-soft">{d}</span>
              </li>
            ))}
          </ul>
        </section>

        <Pricing />
        <Faq />

        {/* L11 Final CTA */}
        <section id="demo" className="mx-auto flex max-w-[1280px] flex-col items-center gap-7 border-t border-rule px-[clamp(20px,4vw,48px)] py-[clamp(72px,9vw,136px)] text-center">
          <svg width="72" height="72" viewBox="0 0 100 100" aria-hidden className="ink">
            <path data-draw="" pathLength={1} d="M58 12 A40 40 0 1 1 24 24" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" />
          </svg>
          <h2 {...rise(0)} className="max-w-[18em] font-mincho text-[clamp(30px,3.6vw,48px)] font-medium leading-[1.2] text-balance">
            Start with one pot this week, and see what it becomes.
          </h2>
          <div {...rise(1)} className="flex flex-wrap items-center justify-center gap-x-[26px] gap-y-3.5">
            <Link href="/" onClick={() => track("landing_cta", { cta: "final" })} className="tap flex min-h-[52px] items-center rounded-[3px] bg-shu px-[26px] text-[18px] font-medium text-on-ink no-underline">
              Try it free for 14 days
            </Link>
            <DemoLink />
          </div>
        </section>
      </main>

      <ConsentNote floating className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[720px] border-x shadow-[0_-20px_40px_-30px_rgba(31,28,25,.5)]" />

      {/* L12 Footer */}
      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-[1280px] flex-wrap justify-between gap-x-12 gap-y-7 px-[clamp(20px,4vw,48px)] pb-12 pt-10">
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-3">
              <Logo size={36} />
              <span className="font-mincho text-[20px]" lang="ja">
                うちばたけ
              </span>
            </span>
            <span className="text-[15px] text-ink-soft">© 2026 Uchibatake</span>
          </div>
          <nav aria-label="Legal" className="flex flex-[1_1_420px] flex-wrap gap-x-6 text-[16px]">
            <Link href="/privacy" className="flex min-h-11 items-center">
              Privacy
            </Link>
            <Link href="/sources" className="flex min-h-11 items-center">
              Where our advice comes from
            </Link>
            {/* These pages come with payments; until then they're named, not linked. */}
            {["Terms", "Imprint (EU)", "Refunds", "Contact"].map((t) => (
              <span key={t} className="flex min-h-11 items-center text-ink-soft">
                {t}
              </span>
            ))}
          </nav>
        </div>
        <p className="mx-auto max-w-[1280px] px-[clamp(20px,4vw,48px)] pb-10 text-[15px] text-ink-soft">Terms, the imprint, refunds (the EU and UK 14-day right to cancel) and contact open with payments.</p>
      </footer>
    </div>
  );
}
