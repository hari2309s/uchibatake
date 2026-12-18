import type { Metadata } from "next";
import { CROPS } from "@uchibatake/content";
import { BackBar } from "@/components/ui/bars";
import { Column } from "@/components/ui/shell";

export const metadata: Metadata = {
  title: "Where our advice comes from · Uchibatake",
  description: "How Uchibatake works out your seasons and planting dates, what it won't say, and the sources for every plant.",
};

/*
 * Each line is true of the code: seasons (content/seasons), crop dates
 * (crops/index.ts windowsFor, crops/timing.ts, crops/japan.ts), notices
 * (lib/forecast.ts), the photo check (lib/diagnose.ts). Change them together.
 */
const HOW: [string, React.ReactNode][] = [
  [
    "Your seasons",
    <>
      Worked out from 30 years (1991–2020) of daily temperatures where you live, from{" "}
      <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
        Open-Meteo
      </a>
      &apos;s weather archive. Around Amsterdam they come from a table we wrote for it.
    </>,
  ],
  [
    "Japan's 72 microseasons",
    <>
      Fixed dates, following{" "}
      <a href="https://www.nippon.com/en/features/h00124/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
        nippon.com&apos;s list
      </a>
      . They sit under your own season as a small poem, and are never used for advice.
    </>,
  ],
  [
    "Sowing and picking dates",
    "In mild, sea-side climates (cool summers, winters above freezing on average) they're the RHS's dates, which were written for exactly that weather. In Japan they come from Sakata Seed's growing calendars for your zone, chosen by your area's yearly temperature. Everywhere else they're worked out from your own typical frost dates and temperatures: weeks before or after the last frost from UNH Extension, the coldest nights young plants can take from Purdue's Vegetable Crops Hotline, and how warm is too warm for lettuce to sprout from Johnny's Selected Seeds. Worked-out dates are give or take a week or two, and the app says so. South of the equator, the RHS dates move by half a year.",
  ],
  ["Frost, heat and rain", "Notices come from the live forecast for your rough area (Open-Meteo), not from the calendar."],
  ["The plant photo check", "The AI you choose can only pick from our own list of known problems. What you read, the signs and the fixes, is our words, never the model's."],
];

const WONT: string[] = [
  "A plant with no source gets no growing facts.",
  "A figure we can't source stays empty rather than guessed, like how many weeks a fleece adds to your season.",
  "Which plants grow well together is gardeners' tradition, and we say so.",
  "A fix we can't source is left out, even a common one.",
];

export default function Page() {
  const crops = [...CROPS].filter((c) => c.sources.length).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Column className="page-enter pb-12">
      <BackBar href="/" label="Uchibatake" />
      <h1 className="px-8 pt-2 font-mincho text-[34px] font-normal leading-[1.2]">Where our advice comes from</h1>
      <p className="px-8 pt-3 body-copy">Growing advice here comes from named sources, and every plant lists its own. Nothing is made up on the spot by an AI. Where we have no source, we say nothing.</p>

      <dl className="flex flex-col px-8 pt-6">
        {HOW.map(([t, d], i) => (
          <div key={t} className="rise flex flex-col gap-1.5 border-t border-rule py-4 last:border-b" style={{ "--i": i } as React.CSSProperties}>
            <dt className="font-mincho text-[20px]">{t}</dt>
            <dd className="body-copy">{d}</dd>
          </div>
        ))}
      </dl>

      <h2 className="px-8 pt-9 font-mincho text-[24px] font-normal">What we won&apos;t say</h2>
      <ul className="m-0 flex list-none flex-col px-8 pt-3">
        {WONT.map((w) => (
          <li key={w} className="border-t border-rule py-3.5 body-copy last:border-b">
            {w}
          </li>
        ))}
      </ul>

      <h2 className="px-8 pt-9 font-mincho text-[24px] font-normal">Every plant, and its sources</h2>
      <p className="px-8 pt-2 text-[16px] text-ink-soft">{crops.length} plants. Each guide in the app links to these too.</p>
      <ul className="m-0 flex list-none flex-col px-8 pt-3">
        {crops.map((c) => (
          <li key={c.id} className="flex flex-col gap-0.5 border-t border-rule py-3 last:border-b">
            <span className="font-mincho text-[19px]">{c.name}</span>
            {c.sources.map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
                {s.title}
              </a>
            ))}
          </li>
        ))}
      </ul>
    </Column>
  );
}
