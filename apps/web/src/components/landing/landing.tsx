"use client";

import { MICROSEASONS, microseasonFor, SEASON_TABLES } from "@uchibatake/content";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import { MonthBand } from "@/components/ui/month-band";
import { Seal } from "@/components/ui/seal";
import { sowAndPick, YearRing } from "@/components/screens/year-ring";
import { readSession, startDemo } from "@/lib/data/session";
import { DEMO_AREA, DEMO_GROW } from "@/lib/demo/place";
import { placeOf } from "@uchibatake/core/place-of";
import { setTheme } from "@/lib/theme";
import { useThemePref } from "@/lib/use-theme";
import { setMode, track } from "@/lib/analytics";
import { ConsentNote } from "@/components/app/consent-note";

/*
 * The marketing page (Uchibatake-Landing, L00–L12). Its own page: the app
 * stays at "/", and every way in leads there. Motion is the app's own: the
 * ink-press seals, the growing-year ring and the month band play when they
 * scroll into view (each mounts then, so its opening animation starts there);
 * text rises, ensō strokes draw. Paying is not open yet: those buttons are
 * disabled until payments are.
 */

const PRICES = {
  eu: { label: "EU €", field: ["€4.99", "€39"], plus: ["€8.99", "€69"], off: "€79", save: ["about €20", "about €38"], vat: "incl. VAT" },
  uk: { label: "UK £", field: ["£4.49", "£35"], plus: ["£7.99", "£59"], off: "£69", save: ["about £19", "about £37"], vat: "incl. VAT" },
  us: { label: "US $", field: ["$4.99", "$39"], plus: ["$8.99", "$69"], off: "$79", save: ["about $20", "about $38"], vat: "" },
} as const;
type Region = keyof typeof PRICES;

const FAQ: [string, string][] = [
  ["Do I need a garden?", "No. A windowsill or one pot on a balcony is enough. Tell it the space you have and it suggests plants that suit it."],
  ["What happens after the trial?", "Payments aren't open yet, so for now the app is free to use. When they open: 14 days of Field+ free, with no card asked for, so nothing is charged. After that, your field stays readable on your phone; choose Field, Field+ or Offline to keep adding to it."],
  ['What does "offline" mean exactly?', "Offline is a one-time purchase with no account and no subscription. Everything that runs on the phone is included. Family sharing is phone to phone: pair once by scanning a code; then, whenever the phones are together on the same Wi-Fi, one shows a code and the other scans it, and they catch up. Not on the same Wi-Fi? Send a field file. It doesn't include the plant photo check, notes while the app is closed, or sharing away from home. Switching it on needs a connection once. After that it goes online only for the weather forecast and, now and then, to check the licence wasn't refunded; it never needs to."],
  ["Can my family share one field?", "Yes. With Field+, between phones anywhere. With Offline, phone to phone at home. Everyone gets a mark and their own small jobs, and children have a simple view."],
  ["Is my data sold?", "No. There are no ads and nothing is sold. Your field lives on your phone, sharing is your choice, and you can export everything as a ZIP."],
  ["Which countries is the advice for?", "Europe (the UK too) and the US, for now. Seasons and planting dates are worked out from 30 years of local temperatures. Where there's no source for your climate, the app says so instead of guessing."],
  ["Can I cancel any time?", "Yes. When payments open, you'll cancel from settings, any time, and your field stays on your phone. The EU and UK 14-day right to cancel will be on the Refunds page, which opens with payments."],
  ["What's the difference between Field+ and Offline?", "Field+ is a subscription: sharing anywhere, the plant photo check, and notes while the app is closed. Offline is paid once, with no account: sharing phone to phone at home, and no photo check or notes while closed."],
];

const JOBS: [string, string][] = [
  ["Water the windowsill basil", "the heating dries pots faster now; the top of the soil is dry to your fingertip."],
  ["Fleece over the lamb's lettuce before dark", "frost is likely tonight, about −1° by 5 am."],
  ["Pick kale for tonight", "a light frost makes it sweeter, and the lower leaves are ready."],
];

// The back garden's year (L05): something to pick April–October; a cold frame adds March, November and December.
const OUT = [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0].map(Boolean);
const WITH_FRAME = [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1].map(Boolean);

// The page's day: 2 January, "Wheat sprouts under snow" (the Home preview shows the same).
const DEMO_DAY = "01-02";
const DEMO_CROPS = ["garlic", "broad-beans", "kale", "leeks", "lambs-lettuce", "spinach", "strawberries", "rhubarb", "basil", "parsley"];

const E = "cubic-bezier(.16,.84,.3,1)";
const h2 = "font-mincho text-[clamp(30px,3.4vw,44px)] font-medium leading-[1.2] text-balance";
const section = "mx-auto max-w-[1280px] border-t border-rule px-[clamp(20px,4vw,48px)] py-[clamp(56px,7vw,104px)]";
const lead = "text-[18px] text-ink-soft text-pretty";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays the page's motion: [data-rise], [data-draw] and [data-spread] get "in" when 20% in view, once. */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  // Coming here within the app (no page load, so the page's script didn't run): hide before the first paint too.
  useLayoutEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("lp-js");
    return () => document.documentElement.classList.remove("lp-js");
  }, []);
  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          e.target.classList.add("in");
        }),
      { threshold: 0.2 }
    );
    el.querySelectorAll("[data-rise],[data-draw],[data-spread]").forEach((x) => io.observe(x));
    // Phones drift gently against the scroll (24px at most); not with reduced motion.
    const phones = [...el.querySelectorAll<HTMLElement>("[data-parallax]")];
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const vh = window.innerHeight;
        for (const p of phones) {
          const r = p.getBoundingClientRect();
          const t = (r.top + r.height / 2 - vh / 2) / vh;
          p.style.transform = `translateY(${Math.max(-24, Math.min(24, -t * 24)).toFixed(1)}px)`;
        }
      });
    };
    if (!reduced()) {
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
    }
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [root]);
}

/** True once the element has been 20% in view (then it stays true). */
function useSeen<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  // Without IntersectionObserver (very old browsers), everything shows at once.
  const [seen, setSeen] = useState(() => typeof window !== "undefined" && !("IntersectionObserver" in window));
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}

/** Rise with a stagger (n × 80 ms). */
const rise = (n = 0) => ({ "data-rise": "", style: { "--d": n } as React.CSSProperties });

/** Is the page showing night washi right now (chosen, or the system's)? */
function useDark(): boolean {
  const pref = useThemePref();
  const system = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-color-scheme: dark)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false
  );
  return pref === "dark" || (pref === "system" && system);
}

/** "Look around a family's field": opens the demo in the app. */
function DemoLink({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className={cn("tap flex min-h-11 items-center text-[17px] underline decoration-rule underline-offset-4 hover:decoration-ink", className)}
      onClick={async () => {
        // Someone with their own field (a guest or an account) isn't switched out of it: they go to their field.
        const own = readSession();
        if (own && own.kind !== "demo") return router.push("/");
        setBusy(true);
        try {
          await startDemo();
          setMode("demo");
          track("demo_opened", { from: "landing" });
          router.push("/");
        } catch {
          setBusy(false);
        }
      }}
    >
      Look around a family&apos;s field
    </button>
  );
}

/**
 * The ensō and the 畑 seal. The ensō draws, then the seal presses in with the
 * app's ink-press (and its bleed): in the header as the page opens, in the
 * footer when it scrolls into view.
 */
function Logo({ size = 40 }: { size?: number }) {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  return (
    <span ref={ref} aria-hidden className="relative flex-none" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 104 104" className="block">
        <path data-draw="" style={{ "--delay": "200ms" } as React.CSSProperties} pathLength={1} d="M70 15 A42 42 0 1 1 24 22" fill="none" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" />
      </svg>
      <span
        className={cn("absolute -right-[5px] bottom-0 flex items-center justify-center rounded-[2px] bg-shu font-mincho leading-none text-on-ink", seen ? "ink-press" : "opacity-0")}
        // After the ensō has mostly drawn (200 ms + 1200 ms); the bleed follows 280 ms into the press.
        style={{ width: size * 0.5, height: size * 0.5, fontSize: Math.max(15, size * 0.38), animationDelay: "900ms, 1180ms" }}
      >
        畑
      </span>
    </span>
  );
}

function Phone({ children, label, className, group }: { children: React.ReactNode; label: string; className?: string; group?: boolean }) {
  return (
    <div data-parallax="" className="mx-auto flex-none">
      <div
        {...rise(2)}
        role={group ? "group" : "img"}
        aria-label={label}
        className={cn("relative flex w-[320px] max-w-full flex-col rounded-[38px] border border-rule bg-washi px-5 pb-[22px] pt-[18px] shadow-[0_30px_60px_-40px_rgba(31,28,25,.5)]", className)}
      >
        {children}
      </div>
    </div>
  );
}

const Ring = ({ open = false }: { open?: boolean }) => <span className={cn("block flex-none rounded-full border-[1.5px] border-ink", open ? "h-9 w-9" : "h-[26px] w-[26px]")} />;

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  const dark = useDark();
  const [heroRef, heroSeen] = useSeen<HTMLSpanElement>();
  useEffect(() => setMode("site"), []);
  return (
    <div ref={root} className="relative min-h-dvh overflow-x-clip">
      <header className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-7 gap-y-3 border-b border-rule px-[clamp(20px,4vw,48px)] py-[18px]">
        <a href="#top" aria-label="Uchibatake, home" className="flex min-h-11 items-center gap-3 no-underline">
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
                <svg width="56" height="56" viewBox="0 0 100 100" aria-hidden>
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

        <Where />
        <Today />
        <Season />
        <GrowAllYear />
        <Family />

        {/* L07 Fish (coming) */}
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
              <span className="text-[15px] tracking-[.06em] text-ink-soft">Field+ · Coming</span>
              <h2 className="font-mincho text-[28px] font-medium leading-[1.25]">Fish, in a pond or a tub</h2>
              <p className="text-[17px] text-ink-soft text-pretty">Raising a few fish to eat, with plants on top if you like. Honest about the amount: a tub gives a few meals a year, a pond a little more. Not ready yet.</p>
            </div>
          </div>
        </section>

        {/* L08 Your field stays yours */}
        <section className={cn(section, "flex flex-wrap gap-x-20 gap-y-9")}>
          <div className="flex flex-[1_1_300px] flex-col gap-5">
            <h2 {...rise(0)} className={h2}>
              Your field stays yours
            </h2>
            <p {...rise(1)} className="max-w-[30em] text-[17px] leading-[1.6] text-ink-body">
              Uchibatake is local-first software, after the essay by Ink &amp; Switch,{" "}
              <a href="https://www.inkandswitch.com/essay/local-first/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                Local-first software: You own your data, in spite of the cloud
              </a>
              . The field on your phone is the real one: it works without a connection, and sharing, when you turn it on, keeps your family&apos;s phones in step.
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
          <svg width="72" height="72" viewBox="0 0 100 100" aria-hidden>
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

/** L02 Wherever you live: five ink drawings. */
function Where() {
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
        <h2 {...rise(0)} className={h2}>
          Wherever you live
        </h2>
        <p {...rise(1)} className={lead}>
          Tell it where you&apos;ll grow, how much sun the spot gets, and where you are. It suggests a few gentle plants that can start now.
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-7 gap-y-9">
        {places.map(([name, line, label, drawing], i) => (
          <figure key={name} {...rise(i)} className="m-0 flex flex-col gap-3.5">
            <div className="grid aspect-[4/3] place-items-center border border-rule bg-card">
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
      <p {...rise(0)} className="border-t border-rule pt-4 text-[16px] text-ink-soft">
        Farms: coming.
      </p>
    </section>
  );
}

/** L03 Today: tick a job and the 済 seal presses in (the app's ink-press). */
function Today() {
  const [done, setDone] = useState<Record<number, boolean>>({ 0: true });
  // The first job's seal waits a moment only for its own first press, when the list comes into view.
  const [touched, setTouched] = useState(false);
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <section className={cn(section, "flex flex-wrap-reverse items-center gap-x-20 gap-y-14")}>
      <Phone label="A plant page for kale: a brush ensō almost closed, ready to pick, sown 10 September." className="gap-[18px]">
        <div className="flex justify-between text-[15px] text-ink-soft">
          <span>‹ Back garden</span>
          <span>9:41</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="font-mincho text-[28px]">Kale</span>
          <span className="text-[15px] text-ink-soft">Back garden · sown 10 Sep</span>
        </div>
        <div className="relative grid place-items-center py-2">
          <svg width="190" height="190" viewBox="0 0 100 100" aria-hidden>
            <path data-draw="" pathLength={1} d="M56 8 A42 42 0 1 1 33 12" fill="none" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
          </svg>
          <span className="absolute text-center font-mincho text-[21px] leading-[1.3]">
            Ready
            <br />
            to pick
          </span>
        </div>
        <div className="flex flex-col gap-0.5 border-t border-rule pt-3">
          <span className="font-mincho text-[16px]" lang="ja">
            ひとこと
          </span>
          <span className="text-[15px] leading-normal">Pick the lower leaves first. The plant keeps growing from the top all winter.</span>
        </div>
      </Phone>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
        <h2 {...rise(0)} className={h2}>
          It tells you what to do today
        </h2>
        <p {...rise(1)} className={cn(lead, "max-w-[34em]")}>
          A few small jobs, each with the reason it&apos;s today. Tick one and a 済 seal stamps in. Nothing piles up, and there are no streaks to keep.
        </p>
        <div ref={ref} className="flex flex-col border-t border-rule">
          {JOBS.map(([title, why], i) => (
            <div key={title} {...rise(i)} className="flex items-start gap-[18px] border-b border-rule py-[18px]">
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
        <p {...rise(0)} className="text-[15px] text-ink-soft">
          Try ticking one. Undo is a tap away.
        </p>
      </div>
    </section>
  );
}

/** L04 Your season: the frost notice, and the app's growing-year ring (it opens when it comes into view). */
function Season() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const ring = useMemo(() => {
    const place = placeOf({ climate: "temperate", area: DEMO_AREA, grow: DEMO_GROW });
    return { now: microseasonFor(DEMO_DAY).index, ...sowAndPick(DEMO_CROPS, place) };
  }, []);
  return (
    <section id="season" className={cn(section, "flex flex-wrap items-center gap-x-20 gap-y-14")}>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-7">
        <h2 {...rise(0)} className={h2}>
          Your season, where you are
        </h2>
        <p {...rise(1)} className={cn(lead, "max-w-[34em]")}>
          Your seasons are worked out from 30 years of temperatures where you live, so planting dates fit your weather, not a calendar from somewhere else. Japan&apos;s 72 microseasons sit underneath, as a small poem.
        </p>
        <div {...rise(2)} className="flex flex-col gap-1.5 border-y border-rule py-[22px]">
          <span className="text-[15px] text-ink-soft">Amsterdam, this week</span>
          <span className="font-mincho text-[clamp(26px,2.6vw,32px)] leading-[1.25]">Deep winter · still, cold air</span>
          <span className="font-mincho text-[17px] text-ink-soft">In Japan: {MICROSEASONS[ring.now].english.replace(/^./, (c) => c.toLowerCase())}</span>
        </div>
        <div {...rise(3)} className="flex items-start gap-[22px]">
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
      <Phone group label="The growing year, as in the app: Amsterdam's seasons around the outside, Japan's 72 microseasons as fine ticks within, today marked in deep winter. Tap a microseason or use the arrows." className="gap-1 px-4">
        <div className="flex justify-between px-1 text-[15px] text-ink-soft">
          <span>The growing year</span>
          <span>9:41</span>
        </div>
        <div ref={ref} className="min-h-[560px]">
          {seen ? <YearRing now={ring.now} table={SEASON_TABLES.amsterdam} sow={ring.sow} pick={ring.pick} inset="mx-1" /> : null}
        </div>
      </Phone>
    </section>
  );
}

/** L05 Grow all year: the app's month band, drawing January to December when it comes into view. */
function GrowAllYear() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <section className={cn(section, "flex flex-col gap-9")}>
      <div className="flex max-w-[42em] flex-col gap-3">
        <span {...rise(0)} className="text-[15px] tracking-[.06em] text-ink-soft">
          Field+
        </span>
        <h2 {...rise(1)} className={h2}>
          Grow all year
        </h2>
        <p {...rise(2)} className={lead}>
          A little shelter turns a short season into a long one. Tell it what you have, a cold frame, fleece, a warm wall, and it shows the months you gain.
        </p>
      </div>
      <div ref={ref} className="min-h-[150px] border-y border-rule py-7">
        {seen ? <MonthBand outside={OUT} sheltered={WITH_FRAME} now={10} outsideLabel="Outside, as it is" shelteredLabel="With a cold frame" /> : null}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-12 gap-y-5">
        <p {...rise(0)} className="text-[17px] text-pretty">
          About three more months of salads and greens.
          <span className="block pt-1 text-[15px] text-ink-soft">From: RHS: cold frames</span>
        </p>
        <p {...rise(1)} className="text-[17px] text-pretty">
          Sensors are optional. Everything works without them.
          <span className="block pt-1 text-[16px] text-ink-soft">If you have one, connect it through Home Assistant or by Bluetooth, and its readings join the notices.</span>
        </p>
      </div>
    </section>
  );
}

/** L06 The whole family: Noor's simple view with her big seal, and everyone's jobs. */
function Family() {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  const people = [
    { mark: { kind: "initial" as const, letter: "I" }, name: "Ida", job: "Reads the cold-frame thermometer each morning" },
    { mark: { kind: "leaf" as const }, name: "Mira, 9", job: "Snail check on the balcony" },
    { mark: { kind: "bean" as const }, name: "Jules, 6", job: "Waters the windowsill" },
    { mark: { kind: "sprout" as const }, name: "Noor, 3", job: "Waters the basil and presses the seal" },
  ];
  return (
    <section id="family" className={cn(section, "flex flex-wrap-reverse items-center gap-x-20 gap-y-14")}>
      <Phone label="Noor's simple view: her sprout mark, one job, water the basil, and a large seal to press herself." className="items-center gap-[22px] pb-[26px] text-center">
        <div className="flex justify-between self-stretch text-[15px] text-ink-soft">
          <span>Noor&apos;s jobs</span>
          <span>9:41</span>
        </div>
        <Avatar mark={{ kind: "sprout" }} size={72} />
        <span className="font-mincho text-[30px] leading-[1.25]">Water the basil</span>
        <span className="text-[17px] text-ink-soft">One small can. Then press the seal.</span>
        <span ref={ref} className="grid h-[112px] w-[112px] place-items-center">
          {seen ? <Seal kind="済" size={112} press delayMs={300} /> : null}
        </span>
        <span className="text-[15px] text-ink-soft">Next: snail check with Mira</span>
      </Phone>
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-6">
        <span {...rise(0)} className="text-[15px] tracking-[.06em] text-ink-soft">
          Field+
        </span>
        <h2 {...rise(1)} className={h2}>
          The whole family
        </h2>
        <p {...rise(2)} className={cn(lead, "max-w-[34em]")}>
          Everyone gets a mark and a few small jobs. Children have a simple view with big words and a seal they press themselves. The field is shared between your phones.
        </p>
        <div className="flex flex-col border-t border-rule">
          {people.map((p, i) => (
            <div key={p.name} {...rise(i)} className="flex items-center gap-4 border-b border-rule py-3.5">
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

function Row({ yes = true, children }: { yes?: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex gap-3 border-b border-rule py-2.5", !yes && "text-ink-soft")}>
      <span aria-hidden className="w-[18px] flex-none">
        {yes ? "✓" : "—"}
      </span>
      <span>
        {!yes ? <span className="sr-only">Not included: </span> : null}
        {children}
      </span>
    </li>
  );
}

/** A price; it crossfades (keyed) when the region or billing changes. */
function Price({ value, unit, sub }: { value: string; unit: string; sub: string }) {
  return (
    <div className="lp-fade flex min-h-20 flex-col gap-0.5">
      <span className="font-mincho text-[42px] leading-[1.1]">
        {value}
        <span className="text-[18px] text-ink-soft"> {unit}</span>
      </span>
      <span className="text-[15px] text-ink-soft">{sub}</span>
    </div>
  );
}

/** L09 Pricing. Paying isn't open yet: those buttons stay disabled until payments are. */
function Pricing() {
  const [region, setRegion] = useState<Region>("eu");
  const [yearly, setYearly] = useState(true);
  const pr = PRICES[region];
  const k = yearly ? 1 : 0;
  const per = yearly ? "/ year" : "/ month";
  const billed = [yearly ? "Billed once a year" : "Billed monthly", pr.vat].filter(Boolean).join(" · ");
  const key = `${region}-${k}`;
  const switchCls = "tap flex min-h-11 items-center px-4 text-[16px]";
  const soon = "tap flex min-h-12 cursor-not-allowed items-center justify-center rounded-[3px] border border-rule px-4 text-center text-[17px] text-ink-soft";
  return (
    <section id="pricing" className={cn(section, "flex flex-col gap-8")}>
      <div className="flex max-w-[40em] flex-col gap-3">
        <h2 {...rise(0)} className={h2}>
          Pricing
        </h2>
        <p {...rise(1)} className={lead}>
          Start with 14 days of Field+. Then pick what suits your household.
        </p>
      </div>
      <div {...rise(2)} className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <div role="radiogroup" aria-label="Region" className="flex flex-wrap rounded-[3px] border border-rule">
          {(Object.keys(PRICES) as Region[]).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={region === r} onClick={() => {
                setRegion(r);
                track("pricing_changed", { region: r, billing: yearly ? "yearly" : "monthly" });
              }} className={switchCls}>
              <span className={region === r ? "border-b-2 border-ink pb-0.5 font-medium" : "pb-1 text-ink-soft"}>{PRICES[r].label}</span>
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Billing" className="flex rounded-[3px] border border-rule">
          {[false, true].map((y) => (
            <button key={String(y)} type="button" role="radio" aria-checked={yearly === y} onClick={() => {
                setYearly(y);
                track("pricing_changed", { region, billing: y ? "yearly" : "monthly" });
              }} className={switchCls}>
              <span className={yearly === y ? "border-b-2 border-ink pb-0.5 font-medium" : "pb-1 text-ink-soft"}>{y ? "Yearly" : "Monthly"}</span>
            </button>
          ))}
        </div>
        <span key={key} className="lp-fade text-[16px] text-ink-soft">
          {yearly ? `Paying yearly saves ${pr.save[0]} on Field and ${pr.save[1]} on Field+.` : "Paying yearly costs less. Switch to see how much."}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-stretch gap-6">
        <article {...rise(0)} className="flex flex-col gap-5 border border-rule bg-card px-[26px] py-7">
          <div className="flex flex-col gap-1">
            <h3 className="font-mincho text-[26px] font-medium">Field</h3>
            <span className="text-[16px] text-ink-soft">The whole garden, on your phone</span>
          </div>
          <Price key={key} value={pr.field[k]} unit={per} sub={billed} />
          <ul className="m-0 flex flex-1 list-none flex-col border-t border-rule p-0 text-[16px]">
            <Row>Spaces, plants, today&apos;s jobs and the journal</Row>
            <Row>Local seasons and recipes</Row>
            <Row>Frost, heat and rain notices</Row>
            <Row>The plant photo check</Row>
            <Row>Notes even when the app is closed</Row>
            <Row yes={false}>Grow all year, sensors, family sharing</Row>
          </ul>
          <button type="button" disabled aria-describedby="pay-soon" className={soon}>
            Start with Field
          </button>
        </article>
        <article {...rise(1)} className="relative flex flex-col gap-5 border-[1.5px] border-ink bg-card px-[26px] py-7">
          <div className="flex flex-col gap-1">
            <span className="font-mincho text-[16px] text-ink-soft">For families</span>
            <h3 className="font-mincho text-[26px] font-medium">Field+</h3>
            <span className="text-[16px] text-ink-soft">Every season, every phone in the house</span>
          </div>
          <Price key={key} value={pr.plus[k]} unit={per} sub={billed} />
          <ul className="m-0 flex flex-1 list-none flex-col border-t border-rule p-0 text-[16px]">
            <Row>Everything in Field</Row>
            <Row>Grow all year: microclimates and sensors</Row>
            <Row>Family sharing between phones, anywhere</Row>
            <Row>
              Fish <span className="text-ink-soft">· Coming</span>
            </Row>
          </ul>
          {/* The trial needs no card, so this one is open: it leads into the app. */}
          <Link href="/" onClick={() => track("landing_cta", { cta: "field_plus_trial" })} className="tap flex min-h-[52px] items-center justify-center rounded-[3px] bg-shu px-4 text-center text-[17px] font-medium text-on-ink no-underline">
            Try Field+ free for 14 days
          </Link>
        </article>
        <article {...rise(2)} className="flex flex-col gap-5 border border-rule bg-card px-[26px] py-7">
          <div className="flex flex-col gap-1">
            <h3 className="font-mincho text-[26px] font-medium">Offline</h3>
            <span className="text-[16px] text-ink-soft">Pay once, keep it</span>
          </div>
          <Price key={key} value={pr.off} unit="once" sub={["One payment, yours to keep", pr.vat].filter(Boolean).join(" · ")} />
          <ul className="m-0 flex flex-1 list-none flex-col border-t border-rule p-0 text-[16px]">
            <Row>No account, no subscription</Row>
            <Row>Everything that runs on the phone, including microclimates, sensors and fish (coming)</Row>
            <Row>
              Phone-to-phone sharing: pair once by scanning a code, then catch up on the same Wi-Fi by scanning each other&apos;s codes, or by a field file
            </Row>
            <Row yes={false}>The plant photo check, notes while the app is closed, sharing away from home</Row>
          </ul>
          <button type="button" disabled aria-describedby="pay-soon" className={soon}>
            Buy Offline
          </button>
          <Link href="/licence" className="tap -mt-2 flex min-h-11 items-center justify-center text-[16px] text-ink-soft underline underline-offset-4">
            I have a licence
          </Link>
        </article>
      </div>
      <div {...rise(0)} className="flex flex-col gap-1.5 border-t border-rule pt-[18px]">
        <p className="text-[17px]">14 days of Field+ free, no card. After that, your field stays readable on your phone.</p>
        <p id="pay-soon" className="text-[16px] text-ink-soft">
          Payments open soon; until then, Field and Offline can&apos;t be bought yet. Prices are set for each region.
        </p>
      </div>
    </section>
  );
}

/** L10 FAQ: the answer settles in, the + turns 45°. */
function Faq() {
  const [open, setOpen] = useState(-1);
  return (
    <section id="faq" className={cn(section, "flex flex-wrap gap-x-20 gap-y-8")}>
      <h2 {...rise(0)} className={cn(h2, "flex-[1_1_280px]")}>
        Questions
      </h2>
      <div className="flex min-w-0 flex-[2_1_520px] flex-col border-t border-rule">
        {FAQ.map(([q, a], i) => (
          <div key={q} {...rise(i)} className="border-b border-rule">
            <h3 className="text-[length:inherit] font-normal">
              <button type="button" aria-expanded={open === i} aria-controls={`faq-a-${i}`} onClick={() => {
                  if (open !== i) track("faq_opened", { question: i });
                  setOpen(open === i ? -1 : i);
                }} className="flex min-h-[60px] w-full items-center justify-between gap-5 py-3.5 text-left">
                <span className="font-mincho text-[20px] leading-[1.4]">{q}</span>
                <span aria-hidden className="flex-none text-[24px] font-light leading-none text-ink-soft" style={{ transform: open === i ? "rotate(45deg)" : "none", transition: `transform 360ms ${E}` }}>
                  +
                </span>
              </button>
            </h3>
            <div id={`faq-a-${i}`} hidden={open !== i} className="lp-answer pb-5 pr-10 text-[17px] leading-[1.65] text-ink-soft text-pretty">
              {a}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
