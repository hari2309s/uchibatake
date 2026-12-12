"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "@/components/ui/cn";
import { track } from "@/lib/analytics";
import { FAQ, PRICES, Region } from "./copy";
import { E, h2, lead, rise, section } from "./shared";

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
export function Pricing() {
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
            <Row>The plant photo check, with your own AI key</Row>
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
            <Row>The plant photo check, with your own AI key</Row>
            <Row yes={false}>Notes while the app is closed, sharing away from home</Row>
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
export function Faq() {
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
