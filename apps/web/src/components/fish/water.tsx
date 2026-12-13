"use client";

import { fishById, FISH, fishMarket, FISH_RULES } from "@uchibatake/content";
import { feedingToday, fishFor, readCheck, type Reading, litresOf, waterLine, waterTempNow, WATER_KIND_NAMES } from "@uchibatake/core/fish";
import { SUN_WORDS } from "@uchibatake/core/space-words";
import type { Space, WaterKind } from "@uchibatake/core/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackBar, CloseButton, Progress } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { ChoiceList, Segmented } from "@/components/ui/choice";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { Sheet } from "@/components/ui/sheet";
import { Column } from "@/components/ui/shell";
import { useFish, useHousehold, useWaterChecks } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { addSpace } from "@/lib/data/repo";
import { useToday } from "@/lib/use-today";

const i = (n: number) => ({ "--i": n }) as React.CSSProperties;
const KIND_HINTS: Record<WaterKind, string> = { pond: "Dug into the garden.", tub: "On a balcony or by the back door.", "tub-plants": "The fish water feeds the plants." };
const PUMP_WORDS = { yes: "Yes", no: "No", unsure: "Not sure" } as const;

/** FI03 Add a water space: the kind, how big, sun and power for an air pump, then a name. */
export function AddWater() {
  const { db } = useData();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<WaterKind | null>(null);
  const [depth, setDepth] = useState("");
  const [litres, setLitres] = useState("");
  const [sun, setSun] = useState<NonNullable<Space["sun"]>>("part");
  const [pump, setPump] = useState<"yes" | "no" | "unsure">("unsure");
  const [name, setName] = useState("");
  const [helper, setHelper] = useState(false);
  const [dims, setDims] = useState({ l: "", w: "", d: "" });
  const [busy, setBusy] = useState(false);
  const num = (s: string) => (s.trim() && Number(s) > 0 ? Math.round(Number(s)) : null);
  const helped = litresOf(Number(dims.l) || 0, Number(dims.w) || 0, Number(dims.d) || 0);

  const save = async () => {
    if (!kind) return;
    setBusy(true);
    try {
      const row = await addSpace(db, {
        name: name.trim() || (kind === "pond" ? "Pond" : "Tub"),
        type: "water",
        facing: null,
        sun_checks: null,
        sun,
        size: null,
        size_note: null,
        containers: [],
        ground: null,
        plan: [],
        rack: null,
        greenhouse: null,
        water: { kind, litres: num(litres), depth_cm: num(depth), pump, filled_on: null },
        sort: (await db.spaces.count()) + 1,
      });
      router.replace(`/spaces/${encodeURIComponent(row.id)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Column>
      <div className="flex items-center justify-between px-5 pt-2">
        {step ? (
          <button type="button" onClick={() => setStep(step - 1)} className="tap flex min-h-11 items-center text-[16px]">
            ‹ Back
          </button>
        ) : (
          <span />
        )}
        <CloseButton href="/fish" />
      </div>
      <div className="px-8 pt-2">
        <Progress total={3} current={step + 1} label={`Step ${step + 1} of 3`} />
      </div>
      {step === 0 ? (
        <div className="flex flex-1 flex-col px-8 pt-4">
          <h1 className="rise font-mincho text-[30px] font-normal leading-[1.2]">Which kind of water?</h1>
          <div className="rise pt-5" style={i(1)}>
            <ChoiceList legend="Kind" hideLegend variant="card" options={(Object.keys(WATER_KIND_NAMES) as WaterKind[]).map((k) => ({ value: k, label: WATER_KIND_NAMES[k], hint: KIND_HINTS[k] }))} value={kind ? [kind] : []} onChange={([k]) => setKind(k)} />
          </div>
          <div className="mt-auto pb-[34px] pt-8">
            <Button className="w-full" disabled={!kind} onClick={() => setStep(1)}>
              Continue
            </Button>
          </div>
        </div>
      ) : step === 1 ? (
        <div className="flex flex-1 flex-col px-8 pt-4">
          <h1 className="rise font-mincho text-[30px] font-normal leading-[1.2]">How big is it?</h1>
          <div className="rise flex flex-col gap-5 pt-5" style={i(1)}>
            <Field label="Deepest point, in cm" inputMode="numeric" value={depth} onChange={(e) => setDepth(e.target.value.replace(/[^\d]/g, ""))} />
            <div className="flex flex-col gap-1">
              <Field label="Litres, about" inputMode="numeric" value={litres} onChange={(e) => setLitres(e.target.value.replace(/[^\d]/g, ""))} />
              <button type="button" onClick={() => setHelper(true)} className="tap flex min-h-11 items-center self-start text-[16px] underline underline-offset-4">
                Help me work out the litres
              </button>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[16px] text-ink-soft">Sun</span>
              <Segmented label="Sun" value={sun} onChange={setSun} options={(Object.keys(SUN_WORDS) as NonNullable<Space["sun"]>[]).map((v) => ({ value: v, label: SUN_WORDS[v] }))} />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[16px] text-ink-soft">Power for an air pump</span>
              <Segmented label="Power for an air pump" value={pump} onChange={setPump} options={(["yes", "no", "unsure"] as const).map((v) => ({ value: v, label: PUMP_WORDS[v] }))} />
            </div>
          </div>
          <div className="mt-auto pb-[34px] pt-8">
            <Button className="w-full" onClick={() => setStep(2)}>
              Continue
            </Button>
          </div>
          <Sheet open={helper} onClose={() => setHelper(false)} title="Help me work out the litres">
            <div className="flex flex-col gap-4 px-8 pb-[34px] pt-2">
              <p className="body-copy">Measure inside, at the waterline. Round tub? Use the width across for both.</p>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Length" inputMode="numeric" value={dims.l} onChange={(e) => setDims({ ...dims, l: e.target.value.replace(/[^\d]/g, "") })} />
                <Field label="Width" inputMode="numeric" value={dims.w} onChange={(e) => setDims({ ...dims, w: e.target.value.replace(/[^\d]/g, "") })} />
                <Field label="Depth" inputMode="numeric" value={dims.d} onChange={(e) => setDims({ ...dims, d: e.target.value.replace(/[^\d]/g, "") })} />
              </div>
              <span className="text-[15px] text-ink-soft">in centimetres</span>
              <p aria-live="polite" className="font-mincho text-[28px]">
                {helped ? `about ${helped.toLocaleString("en-GB")} litres` : "—"}
              </p>
              <Button
                disabled={!helped}
                onClick={() => {
                  setLitres(String(helped));
                  if (!depth && dims.d) setDepth(dims.d);
                  setHelper(false);
                }}
              >
                {helped ? `Use ${helped.toLocaleString("en-GB")} litres` : "Use these litres"}
              </Button>
            </div>
          </Sheet>
        </div>
      ) : (
        <div className="flex flex-1 flex-col px-8 pt-4">
          <h1 className="rise font-mincho text-[30px] font-normal leading-[1.2]">What do you call it?</h1>
          <div className="rise pt-5" style={i(1)}>
            <Field label="Name" placeholder={kind === "pond" ? "Back garden pond" : "Balcony tub"} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </div>
          <div className="mt-auto pb-[34px] pt-8">
            <Button variant="accent" className="w-full" disabled={busy} onClick={save}>
              Add this water
            </Button>
          </div>
        </div>
      )}
    </Column>
  );
}

/** FI07 / FI16: a water space's page. Before fish: let the water settle, and the checks so far. */
/** One line on the newest check: all fine, or what needs looking at (said in words, never colour). */
function lastCheckLine(readings: Reading[]): string {
  const off = readings.filter((r) => r.attention);
  if (!readings.length) return "The last check had no readings.";
  if (!off.length) return "The last check looked fine.";
  return `At the last check, ${off.map((r) => (r.key === "ph" ? "pH" : r.name.toLowerCase())).join(" and ")} ${off.length > 1 ? "need" : "needs"} a look.`;
}

export function WaterSpace({ space }: { space: Space }) {
  const household = useHousehold();
  const fish = useFish(space.id);
  const checks = useWaterChecks(space.id);
  const today = useToday();
  const home = (fish ?? []).filter((f) => f.status === "home");
  const market = fishMarket(household?.country);
  const notHere = market ? FISH_RULES[market].notHere : {};
  const litres = space.water?.litres ?? null;
  const suits = FISH.filter((f) => f.where === "outdoors" && !notHere[f.id]);
  const href = (view: string) => `/spaces/${encodeURIComponent(space.id)}/${view}`;
  return (
    <div className="pb-10">
      <BackBar href="/spaces" label="Spaces" />
      <div className="flex flex-col gap-1 px-8 pt-2">
        <h1 className="rise font-mincho text-[34px] font-normal leading-[1.15]">{space.name}</h1>
        <span className="rise text-[16px] text-ink-soft" style={i(1)}>
          {waterLine(space) || WATER_KIND_NAMES[space.water?.kind ?? "tub"]}
        </span>
      </div>
      {home.length ? (
        <ul className="m-0 flex list-none flex-col px-8 pt-5">
          {home.map((f, k) => (
            <li key={f.id} className="rise flex items-baseline justify-between border-t border-rule py-3 last:border-b" style={i(k + 2)}>
              <span className="font-mincho text-[21px]">
                {f.count} {fishById(f.fish_id)?.name.toLowerCase() ?? "fish"}
              </span>
              <span className="text-[16px] text-ink-soft">home since {new Date(`${f.home_on}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {home.length && checks && today ? (
        <nav className="rise flex flex-col px-8 pt-6" style={i(2)} aria-label="Looking after the fish">
          {[
            { view: "fish-feed", title: feedingToday(waterTempNow(checks, today)).title, sub: "Today's food, by the water's temperature" },
            { view: "fish-care", title: "Looking after them", sub: "What well looks like, and what to do if not" },
            { view: "fish-harvest", title: "Taking fish for the table", sub: "When they're grown: a quick, kind end" },
            { view: "fish-end", title: "A fish died, or went to a new home", sub: "We'll keep the count right" },
          ].map((l) => (
            <Link key={l.view} href={href(l.view)} className="tap flex min-h-14 flex-col justify-center border-t border-rule py-2 last:border-b">
              <span className="text-[17px]">{l.title}</span>
              <span className="text-[15px] text-ink-soft">{l.sub}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      {home.length ? null : (
        <div className="rise flex flex-col gap-3 px-8 pt-6" style={i(2)}>
          {fish?.length ? (
            <>
              <p className="font-mincho text-[21px] leading-[1.45]">No fish in it now. The water is still yours to keep checking.</p>
              <ButtonLink href={href("fish-home")} variant="primary" className="w-full">
                Bring fish home
              </ButtonLink>
            </>
          ) : (
            <>
              <p className="font-mincho text-[21px] leading-[1.45]">No fish here yet. Start by letting the water settle.</p>
              <ButtonLink href={href("settle")} variant="primary" className="w-full">
                Get the water ready
              </ButtonLink>
            </>
          )}
        </div>
      )}
      <section className="rise flex flex-col px-8 pt-7" style={i(3)} aria-label="Water checks">
        <span className="pb-1 text-[16px] text-ink-soft">Water checks</span>
        {checks?.length && home.length ? <p className="pb-2 text-[17px]">{lastCheckLine(readCheck(checks[0], { settling: false, plantsOnTop: space.water?.kind === "tub-plants", fish: fishById(home[0].fish_id) }))}</p> : null}
        {checks?.length ? (
          checks.slice(0, 3).map((c) => (
            <div key={c.id} className="flex min-h-11 items-center justify-between border-t border-rule text-[16px] last:border-b">
              <span>{new Date(`${c.on}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
              <span className="font-mincho text-[18px]">{c.temp !== null ? `${c.temp}°` : ""}</span>
            </div>
          ))
        ) : (
          <div className="flex flex-col gap-2 border-y border-rule py-3">
            <span className="text-[17px]">No water checks yet</span>
            <span className="text-[16px] text-ink-soft">A test kit and five minutes. We&apos;ll keep the record.</span>
            <ButtonLink href={href("check")} variant="outline" className="mt-1">
              Add a check
            </ButtonLink>
          </div>
        )}
      </section>
      {litres && !home.length ? (
        <section className="rise flex flex-col px-8 pt-7" style={i(4)} aria-label="Fish for this water">
          <span className="pb-1 text-[16px] text-ink-soft">Grown fish this water can hold</span>
          {suits.map((f) => {
            const n = fishFor(litres, f);
            return (
              <div key={f.id} className="flex min-h-11 items-center justify-between border-t border-rule text-[16px] last:border-b">
                <span>{f.name}</span>
                <span className="text-ink-soft">{n ? `up to ${n}` : "too little water"}</span>
              </div>
            );
          })}
          <span className="pt-2 text-[15px] text-ink-soft">At 5 kg of fish per 1,000 litres: the most FAO suggests for low-density units.</span>
        </section>
      ) : null}
      <Hitokoto className="rise mx-8 mt-7">Never let fish or water plants go into ponds, canals or rivers.</Hitokoto>
    </div>
  );
}
