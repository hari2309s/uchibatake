"use client";

import { FISH, FISH_MARKET_NAMES, FISH_RULES, fishMarket, fishMonth, POND_FEED, RHS_POND, type Fish, type FishMarket, type Source } from "@uchibatake/content";
import Link from "next/link";
import { BackBar } from "@/components/ui/bars";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Hitokoto } from "@/components/ui/notes";
import { PageLoader } from "@/components/ui/page-loader";
import { useHousehold } from "@/lib/data/hooks";
import { useToday } from "@/lib/use-today";

/*
 * Fish, "just looking" (Phase A): FI01, FI02, FI04 and FI14 as reading only,
 * with no water space yet. Every fact comes from @uchibatake/content's fish
 * data and its sources; where the design has a placeholder we hold no source
 * for (meals a year, months to harvest outdoors, winter depths), we say less.
 */

const i = (n: number) => ({ "--i": n }) as React.CSSProperties;
const deg = ([a, b]: [number, number]) => `${a}–${b}°`;

function From({ sources }: { sources: Source[] }) {
  return (
    <span className="text-[15px] text-ink-soft">
      From:{" "}
      {sources.map((s, k) => (
        <span key={s.url}>
          {k ? " · " : null}
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
            {s.title}
          </a>
        </span>
      ))}
    </span>
  );
}

const DRAW = { fill: "none", stroke: "currentColor", strokeWidth: 1.5 } as const;
const KINDS: [string, string, React.ReactNode][] = [
  ["A pond", "Dug into the garden.", <g key="p"><ellipse cx="32" cy="30" rx="26" ry="12" {...DRAW} /><path d="M20 30c4-3 8-3 12 0M36 26c3-2 6-2 9 0" {...DRAW} strokeWidth={1.2} /></g>],
  ["A tub", "On a balcony or by the back door.", <path key="t" d="M12 16h40l-4 28H16zM16 24h32" {...DRAW} />],
  ["A tub with plants on top", "The fish water feeds the plants.", <path key="a" d="M12 26h40l-4 20H16zM10 20h44v6H10zM22 20v-8M22 14c-4 0-6-3-6-6 4 0 6 3 6 6M38 20v-10M38 12c4 0 6-3 6-6-4 0-6 3-6 6" {...DRAW} />],
];

/** FI01 Fish in your field. */
export function FishIntro() {
  return (
    <div className="flex min-h-full flex-1 flex-col pb-[34px]">
      <BackBar href="/spaces" label="Spaces" />
      <div className="flex flex-col gap-2.5 px-7 pt-3.5">
        <h1 className="rise font-mincho text-[30px] font-medium leading-[1.2]">Fish, alongside the plants</h1>
        <p className="rise text-[17px] leading-[1.55] text-ink-soft" style={i(1)}>
          A few fish can live in your field and, in time, become a meal. It&apos;s a small amount of food and a lot of care, so here is how it really is.
        </p>
      </div>
      <ul className="m-0 flex list-none flex-col px-7 pt-[18px]">
        {KINDS.map(([name, line, art], k) => (
          <li key={name} className="rise flex items-center gap-4 border-t border-rule py-3.5" style={i(k + 2)}>
            <svg width="64" height="52" viewBox="0 0 64 52" aria-hidden className="flex-none bg-card">
              {art}
            </svg>
            <span className="flex flex-col gap-0.5">
              <span className="text-[17px] font-medium">{name}</span>
              <span className="text-[16px] text-ink-soft">{line}</span>
            </span>
          </li>
        ))}
        <li className="rise flex items-center gap-4 border-y border-rule py-3.5" style={i(5)}>
          <svg width="64" height="52" viewBox="0 0 64 52" aria-hidden className="flex-none bg-card">
            <circle cx="32" cy="26" r="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" pathLength={100} strokeDasharray="84 200" transform="rotate(-60 32 26)" />
          </svg>
          <span className="flex flex-col gap-0.5">
            <span className="text-[17px] font-medium">Just looking for now</span>
            <span className="text-[16px] text-ink-soft">Read how it works. No setup needed.</span>
          </span>
        </li>
      </ul>
      <p className="rise px-7 pt-4 text-[16px] leading-normal text-ink-soft" style={i(6)}>
        Outdoors, fish grow slowly: carp take 2 to 4 summers to reach 1–2 kg in cool climates.
      </p>
      <Hitokoto className="rise mx-7 mt-[18px]">Fish are animals you&apos;ll care for every day until harvest, even in the holidays. Someone needs to feed them when you&apos;re away.</Hitokoto>
      <nav aria-label="Read more" className="rise flex flex-col px-7 pt-5" style={i(7)}>
        {[
          ["/fish/kinds", "Fish that suit where you live"],
          ["/fish/winter", "Fish through winter"],
        ].map(([href, t]) => (
          <Link key={href} href={href} className="tap flex min-h-12 items-center justify-between border-t border-rule text-[17px] last:border-b">
            {t} <span aria-hidden>›</span>
          </Link>
        ))}
      </nav>
      <div className="mt-auto px-7 pt-8">
        <ButtonLink href="/fish/allowed" variant="accent" className="w-full">
          First, check the rules here
        </ButtonLink>
      </div>
    </div>
  );
}

function useMarket(): { loading: boolean; market: FishMarket | null; place: string | null } {
  const household = useHousehold();
  if (!household) return { loading: true, market: null, place: null };
  const market = fishMarket(household.country);
  const name = household.place || null;
  return { loading: false, market, place: name };
}

/** FI02 Is it allowed where you live? */
export function FishAllowed() {
  const { loading, market, place } = useMarket();
  if (loading) return <PageLoader back={{ href: "/fish", label: "Back" }} />;
  const rules = market ? FISH_RULES[market] : null;
  const others = (Object.keys(FISH_RULES) as FishMarket[]).filter((m) => m !== market);
  return (
    <div className="flex min-h-full flex-1 flex-col pb-[26px]">
      <BackBar href="/fish" label="Back" />
      <div className="flex flex-col gap-1.5 px-7 pt-1">
        <h1 className="rise font-mincho text-[28px] font-medium leading-[1.2]">Is it allowed where you live?</h1>
        <p className="rise text-[16px] leading-normal text-ink-soft" style={i(1)}>
          Some fish can&apos;t be kept or moved in some places, and some places ask you to register.
        </p>
      </div>
      {rules && market ? (
        <div className="rise mx-7 mt-3 flex flex-col gap-1.5 border-y border-rule py-2.5" style={i(2)}>
          <span className="text-[15px] uppercase tracking-[.12em] text-ink-soft">{[place, FISH_MARKET_NAMES[market]].filter(Boolean).join(" · ")}</span>
          <span className="text-[17px] leading-[1.45]">{rules.answer}</span>
          <span className="text-[16px] text-ink-soft">{rules.checkLocally}</span>
          <From sources={rules.sources} />
        </div>
      ) : (
        <div className="rise mx-5 mt-3 flex flex-col gap-0.5 border border-dashed border-ink-soft bg-card px-3.5 py-2.5" style={i(2)}>
          <span className="text-[15px] text-ink-soft">When we don&apos;t know</span>
          <p className="text-[16px] leading-[1.45]">We couldn&apos;t find the rules for your area. Your local council or fisheries office will know.</p>
        </div>
      )}
      <div className="rise flex flex-col px-7 pt-2.5" style={i(3)}>
        <span className="pb-0.5 text-[16px] text-ink-soft">{rules ? "The same answer, elsewhere" : "Where we know the rules"}</span>
        {others.map((m) => (
          <div key={m} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-rule py-1.5 text-[16px]">
            <span>{FISH_MARKET_NAMES[m]}</span>
            <span className="text-ink-soft">{FISH_RULES[m].short}</span>
          </div>
        ))}
      </div>
      {rules ? (
        <div className="rise mx-5 mt-3 flex flex-col gap-0.5 border border-dashed border-ink-soft bg-card px-3.5 py-2.5" style={i(4)}>
          <span className="text-[15px] text-ink-soft">When we don&apos;t know</span>
          <p className="text-[16px] leading-[1.45]">For anything not named here, your local council or fisheries office will know.</p>
        </div>
      ) : null}
      <Hitokoto className="rise mx-7 mt-2.5">Never let fish or water plants go into ponds, canals or rivers. Even one can upset the wild water.</Hitokoto>
      <div className="mt-auto px-7 pt-8">
        <ButtonLink href="/fish/kinds" variant="accent" className="w-full">
          That&apos;s clear, carry on
        </ButtonLink>
      </div>
    </div>
  );
}

function FishCard({ fish }: { fish: Fish }) {
  const fact = (label: string, value: string) => (
    <span>
      {label}
      <br />
      <b className="font-mincho text-[18px] font-medium text-ink">{value}</b>
    </span>
  );
  return (
    <div className="flex flex-col gap-1.5 border border-rule bg-card px-4 py-3.5">
      <span className="font-mincho text-[21px]">{fish.name}</span>
      <div className="grid grid-cols-2 gap-1.5 text-[15px] text-ink-soft">
        {fact("Likes", deg(fish.best))}
        {fact("Lives in", deg(fish.survives))}
      </div>
      <span className="text-[16px] leading-[1.4]">{fish.note}</span>
      <span className="text-[16px] leading-[1.4] text-ink-soft">{fish.growth}</span>
      <From sources={fish.sources} />
    </div>
  );
}

/** FI04 Fish that suit, for where you live (no water space yet). */
export function FishKinds() {
  const { loading, market, place } = useMarket();
  if (loading) return <PageLoader back={{ href: "/fish", label: "Back" }} />;
  const rules = market ? FISH_RULES[market] : null;
  const outdoors = FISH.filter((f) => f.where === "outdoors" && !rules?.notHere[f.id]);
  const notQuite = FISH.filter((f) => f.where !== "outdoors" || rules?.notHere[f.id]);
  return (
    <div className="pb-10">
      <BackBar href="/fish" label="Back" />
      <div className="flex flex-col gap-1.5 px-7 pt-2">
        <h1 className="rise font-mincho text-[27px] font-medium leading-[1.2]">Fish that suit where you live</h1>
        <span className="rise text-[16px] text-ink-soft" style={i(1)}>
          {[place, "outdoors in a pond or tub"].filter(Boolean).join(" · ")}
        </span>
      </div>
      <div className="flex flex-col gap-2.5 px-5 pt-3.5">
        {outdoors.map((f, k) => (
          <div key={f.id} className="rise" style={i(k + 2)}>
            <FishCard fish={f} />
          </div>
        ))}
      </div>
      {notQuite.length || rules?.banned.length ? (
        <div className="rise flex flex-col px-7 pt-[18px]" style={i(outdoors.length + 2)}>
          <span className="pb-1 text-[16px] text-ink-soft">Not quite right here</span>
          {notQuite.map((f) => (
            <div key={f.id} className="flex flex-col gap-0.5 border-t border-rule py-2.5 last:border-b">
              <span className="text-[17px]">
                {f.name} · {rules?.notHere[f.id] ? "check first" : "not for your winter"}
              </span>
              <span className="text-[16px] text-ink-soft">{rules?.notHere[f.id] ?? f.note}</span>
            </div>
          ))}
          {rules?.banned.length ? (
            <div className="flex flex-col gap-0.5 border-y border-rule py-2.5">
              <span className="text-[17px]">{rules.banned.join(", ")} · not allowed</span>
              <span className="text-[16px] text-ink-soft">On the invasive species list here, so they can&apos;t be kept.</span>
            </div>
          ) : null}
        </div>
      ) : null}
      <p className="rise px-7 pt-4 text-[16px] text-ink-soft" style={i(outdoors.length + 3)}>
        How many fish suit your water shows once you add a pond or tub.
      </p>
      <div className="rise px-7 pt-5" style={i(outdoors.length + 4)}>
        <ButtonLink href="/fish/new" variant="outline" className="w-full">
          Add a pond or tub
        </ButtonLink>
      </div>
    </div>
  );
}

const LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STATE_WORDS = { feeding: "feeding and growing", slow: "slow", resting: "resting" } as const;

/** FI14 Fish through winter: the fish months from this place's average temperatures. */
export function FishWinter() {
  const household = useHousehold();
  const today = useToday();
  if (!household || !today) return <PageLoader back={{ href: "/fish", label: "Back" }} />;
  const temps = household.grow?.meanTemp ?? null;
  const now = Number(today.slice(5, 7)) - 1;
  const months = temps?.map(fishMonth) ?? null;
  return (
    <div className="pb-10">
      <BackBar href="/fish" label="Back" />
      <h1 className="rise px-7 pt-1 font-mincho text-[28px] font-medium">Fish through winter</h1>
      {months ? (
        <div className="rise flex flex-col gap-1.5 px-7 pt-3.5" style={i(1)}>
          <span className="text-[16px]">Fish months{household.place ? ` · ${household.place}` : ""}</span>
          <div className="grid grid-cols-12 gap-[3px]" role="list" aria-label="Fish months">
            {months.map((m, k) => (
              <span
                key={k}
                role="listitem"
                aria-label={`${MONTHS[k]}: ${STATE_WORDS[m]}`}
                className={cn("band-cell h-6", m === "feeding" ? "bg-ink" : m === "slow" ? "bg-ink-soft" : "border-[1.5px] border-dashed border-ink-soft", k === now && "outline outline-1 outline-offset-2 outline-ink")}
                style={{ animationDelay: `${k * 60}ms` }}
              />
            ))}
          </div>
          <div aria-hidden className="grid grid-cols-12 gap-[3px] text-center font-mincho text-[15px] text-ink-soft">
            {LETTERS.map((l, k) => (
              <span key={k}>{l}</span>
            ))}
          </div>
          <span className="text-[15px] text-ink-soft">Solid = feeding and growing · soft = slow · dashed = resting</span>
          <span className="text-[15px] text-ink-soft">Roughly, from the average air temperature here. The water itself is what counts: measure it.</span>
        </div>
      ) : (
        <p className="rise px-7 pt-3.5 body-copy" style={i(1)}>
          Once Uchibatake knows where you are, the fish months for your place show here.
        </p>
      )}
      <div className="rise mx-7 mt-4 flex flex-col gap-1 border-t border-rule py-3" style={i(2)}>
        <span className="text-[17px] font-medium">Feeding as it cools</span>
        <p className="text-[16px] leading-normal text-ink-soft">Feed less once the water stays below about 10°, and stop below about 5°. Start again when it holds 10° in spring.</p>
        <From sources={[POND_FEED]} />
      </div>
      <div className="rise mx-7 flex flex-col gap-1 border-t border-rule py-3" style={i(3)}>
        <span className="text-[17px] font-medium">If it freezes over</span>
        <p className="text-[16px] leading-normal text-ink-soft">Act if a pond with fish freezes over: the oxygen in the water can run low.</p>
        <From sources={[RHS_POND]} />
      </div>
      <div className="rise mx-7 flex flex-col gap-1 border-y border-rule py-3" style={i(4)}>
        <span className="text-[17px] font-medium">Small tubs</span>
        <p className="text-[16px] leading-normal text-ink-soft">We don&apos;t have a source yet for how deep water must be to keep fish through winter here. Ask a local fish keeper before the cold comes.</p>
      </div>
    </div>
  );
}
