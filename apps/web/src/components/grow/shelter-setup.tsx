"use client";

import { protectionById, type ProtectionId } from "@uchibatake/content";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CloseButton, Progress } from "@/components/ui/bars";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Hitokoto } from "@/components/ui/notes";
import { PageLoader } from "@/components/ui/page-loader";
import { Stepper } from "@/components/ui/stepper";
import { useHousehold, useMembers, useSettings, useSpaces } from "@/lib/data/hooks";
import { meOf } from "@/lib/data/me";
import { useData } from "@/lib/data/provider";
import { addReading, update } from "@/lib/data/repo";
import type { Reading } from "@uchibatake/core/types";
import { deg, toUnits } from "@uchibatake/core/forecast";
import { useForecastState } from "@/lib/forecast-context";
import { FACING_WORDS, isIndoors } from "@uchibatake/core/space-words";
import { finishedReadings, hotSummer, protectionsFor, rankForShelter } from "@uchibatake/core/microclimate";
import { placeOf } from "@/lib/place-climate";
import { isoDate } from "@uchibatake/core/dates";
import { useAllReadings, useSensorHours, useSensors } from "@/lib/data/hooks";
import { HistoryLine } from "@/components/screens/sensor-views";
import { hourKey } from "@/lib/sensors/record";
import { agoWords, clockWords, latestHours, stateOf } from "@uchibatake/core/sensor-words";
import { useNow } from "@/lib/use-now";
import { track } from "@/lib/analytics";
import { ProtectionDrawing, effectLine, fToC } from "./shared";
import { Dial, lastNightOf } from "./sheltered-year";

type Step = "space" | "protect" | "cold" | "indoors";

/** MC02–MC05: choose a space, what you have, how cold it gets (optional), indoors. Then MC06. */
export function ShelterSetup() {
  const { db, session } = useData();
  const router = useRouter();
  const params = useSearchParams();
  const household = useHousehold();
  const spaces = useSpaces();
  const settings = useSettings();
  const members = useMembers();
  const { forecast } = useForecastState();
  const [chosen, setChosen] = useState<string | null>(params.get("space"));
  const [rawStep, setStep] = useState<Step>(params.get("space") ? "protect" : "space");
  const [protections, setProtections] = useState<ProtectionId[] | null>(null);
  const [warmWall, setWarmWall] = useState<boolean | null>(null);
  const [low, setLow] = useState<number | null>(null);
  const [high, setHigh] = useState<number | null>(null);
  const [nightLow, setNightLow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const found = spaces?.find((s) => s.id === chosen);
  const allReadings = useAllReadings();
  const sensors = useSensors();
  const now = useNow();
  // Back to 6 pm the evening before last: the last whole night, whatever the time now.
  const since = hourKey(new Date(now - 40 * 3_600_000));
  const hours = useSensorHours(since);
  const readingsBySpace = useMemo(() => {
    const out: Record<string, Reading[]> = {};
    for (const r of finishedReadings(allReadings ?? [], now)) (out[r.space_id] ??= []).push(r);
    return out;
  }, [allReadings, now]);
  if (!household || !spaces || !settings) return <PageLoader />;
  const units = settings.units;
  const place = placeOf(household);
  const hot = hotSummer(place);
  // A space from a link that isn't there (deleted, mistyped): choose one instead.
  const space = found;
  const indoors = !!space && isIndoors(space);
  // From a link straight to an indoor space: its first step is Indoors, not protections.
  const step: Step = !space && rawStep !== "space" ? "space" : rawStep === "protect" && indoors ? "indoors" : rawStep;
  const order: Step[] = ["space", indoors ? "indoors" : "protect", ...(indoors ? [] : (["cold"] as Step[]))];
  const at = order.indexOf(step) + 1;
  const total = order.length + 1; // and "your year"
  const chosenProtections = protections ?? space?.shelter?.protections ?? [];
  const wall = warmWall ?? space?.shelter?.warm_wall ?? false;
  const me = meOf(members, session);

  const finish = async (withReading: boolean) => {
    if (!space || busy) return;
    setBusy(true);
    try {
      if (indoors) await update(db.spaces, space.id, { night_low: nightLow !== null ? fToC(nightLow, units) : (space.night_low ?? null) });
      else await update(db.spaces, space.id, { shelter: { protections: chosenProtections, warm_wall: wall } });
      if (withReading && (low !== null || high !== null)) {
        // Both numbers as shown (one may be the starting value the family agreed with).
        const lo = low ?? toUnits(2, units);
        const hi = Math.max(lo, high ?? toUnits(9, units));
        await addReading(db, { space_id: space.id, on: isoDate(), low: fToC(lo, units), high: fToC(hi, units), outside_low: forecast?.days[0]?.lo ?? null, by: me?.id ?? null, source: "typed" });
      }
      track("shelter_saved", { protections: indoors ? 0 : chosenProtections.length, indoors });
      router.replace(`/spaces/${space.id}/sheltered`);
    } finally {
      setBusy(false);
    }
  };

  const frame = (title: string, eyebrow: string, body: React.ReactNode, action: React.ReactNode) => (
    <div className="flex min-h-dvh flex-col">
      <div className="flex h-12 items-center justify-between pl-8 pr-5">
        <Progress total={total} current={at} />
        <CloseButton href={space ? `/spaces/${space.id}/grow` : "/grow"} />
      </div>
      <div key={step} className="page-enter flex flex-col">
        <div className="flex flex-col gap-2 px-8 pt-4">
          <span className="text-[16px] text-ink-soft">{eyebrow}</span>
          <h1 className="font-mincho text-[30px] font-normal leading-[1.2]">{title}</h1>
        </div>
        {body}
      </div>
      <div className="washi sticky bottom-0 z-10 mt-auto flex flex-col gap-2.5 px-8 pb-[34px] pt-5">{action}</div>
    </div>
  );

  if (step === "space") {
    const ranked = rankForShelter(spaces, readingsBySpace, units);
    return frame(
      "Which space should we shelter?",
      `Step 1 of ${total}`,
      <ul className="px-8 pt-5">
        {ranked.map((r, i) => (
          <li key={r.space.id} className="rise border-t border-rule last:border-b" style={{ "--i": i } as React.CSSProperties}>
            <button type="button" aria-pressed={chosen === r.space.id} onClick={() => setChosen(r.space.id)} className={cn("tap flex w-full flex-col gap-1 py-4 text-left", chosen === r.space.id && "pl-3 border-l-2 border-ink")}>
              <span className="font-mincho text-[21px]">
                {r.space.name}
                {r.space.facing ? <span className="text-[16px] text-ink-soft"> · {FACING_WORDS[r.space.facing].toLowerCase()}</span> : null}
              </span>
              <span className="text-[16px] leading-normal text-ink-soft">{r.reason}</span>
            </button>
          </li>
        ))}
      </ul>,
      <Button disabled={!chosen} onClick={() => setStep(indoors ? "indoors" : "protect")}>
        Continue
      </Button>
    );
  }

  if (!space) return <PageLoader />;

  if (step === "indoors") {
    const shown = nightLow ?? toUnits(space.night_low ?? 14, units);
    return frame(
      "Indoors",
      `Step 2 of ${total} · ${space.name}`,
      <div className="flex flex-col gap-6 px-8 pt-5">
        <p className="text-[17px] leading-[1.6] text-ink-body">
          {space.facing ? `Faces ${FACING_WORDS[space.facing].toLowerCase()}. ` : ""}
          {space.rack?.light === "yes" && space.rack.light_on ? `Grow light ${space.rack.light_on} to ${space.rack.light_off}. ` : ""}
          Already indoors, so most leafy crops and herbs can grow here all year.
        </p>
        {(() => {
          // MC05 with a sensor: what it measured, and when (the only line that differs between the modes).
          const s = sensors?.find((x) => x.space_id === space.id && x.kind === "air" && !x.removed_on);
          const last = s && hours ? latestHours(hours).get(s.id) : undefined;
          if (!s || !last || stateOf(s, last, now) === "quiet") return null;
          return (
            <p className="text-[16px] leading-normal text-ink-soft">
              Measured: {[last.temp !== null ? `room ${deg(last.temp, units)}` : null, last.humidity !== null ? `humidity ${Math.round(last.humidity)}%` : null].filter(Boolean).join(", ")}. Sensor · {agoWords(last.last_at, now)}
            </p>
          );
        })()}
        <div className="flex flex-col gap-3">
          <span className="text-[17px]">How cold does the room get at night?</span>
          <Stepper label="Coldest at night" value={shown} display={`${shown}°`} onChange={setNightLow} min={units === "F" ? 32 : 0} max={units === "F" ? 86 : 30} />
        </div>
        <Hitokoto>Humidity is how much water is in the air. Most leaves are happy between 40 and 70%.</Hitokoto>
      </div>,
      <Button disabled={busy} onClick={() => void finish(false)}>
        See your year
      </Button>
    );
  }

  if (step === "protect") {
    const offered = protectionsFor(space, hot);
    const toggle = (id: ProtectionId) => setProtections(chosenProtections.includes(id) ? chosenProtections.filter((x) => x !== id) : [...chosenProtections, id]);
    return frame(
      "What do you have, or could make?",
      `Step 2 of ${total} · ${space.name}`,
      <div className="flex flex-col px-8 pt-4">
        {offered.map((id, i) => {
          const p = protectionById(id)!;
          const on = chosenProtections.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(id)}
              className={cn("rise tap mt-3 flex gap-4 rounded-[4px] p-3.5 text-left transition-[border-color] duration-300", on ? "border-2 border-ink" : "border border-rule")}
              style={{ "--i": i } as React.CSSProperties}
            >
              <ProtectionDrawing id={id} />
              <span className="flex flex-col gap-1">
                <span className="text-[17px] font-medium">
                  {p.name}
                  {on ? <span className="pop inline-block pl-1.5">✓</span> : null}
                </span>
                <span className="text-[16px] leading-normal text-ink-body">{p.line}</span>
                <span className="text-[15px] text-ink-soft">{p.how}</span>
                <span className="text-[15px] leading-normal text-ink-soft">{effectLine(p)}</span>
              </span>
            </button>
          );
        })}
        {space.type === "balcony" || space.type === "backyard" ? (
          <label className="tap mt-5 flex min-h-12 cursor-pointer items-center gap-3 text-[17px]">
            <input type="checkbox" checked={wall} onChange={(e) => setWarmWall(e.target.checked)} className="h-5 w-5 accent-[var(--ink)]" />
            A warm wall behind it (a house wall facing the sun)
          </label>
        ) : null}
      </div>,
      <Button onClick={() => setStep("cold")}>{chosenProtections.length || wall ? "Continue" : "Skip for now"}</Button>
    );
  }

  // step === "cold": with a sensor that read last night, MC04b (nothing to type); otherwise MC04a.
  const airSensor = sensors?.find((x) => x.space_id === space.id && x.kind === "air" && !x.removed_on);
  const lastNight = airSensor && hours ? lastNightOf(hours.filter((h) => h.sensor_id === airSensor.id), now) : null;
  if (lastNight) {
    const outsideLow = readingsBySpace[space.id]?.find((r) => r.source === "sensor" && r.on === lastNight.on)?.outside_low ?? null;
    const warmer = outsideLow !== null ? Math.round(lastNight.low - outsideLow) : null;
    const diff = warmer !== null ? Math.abs(toUnits(warmer, units) - toUnits(0, units)) : null;
    return frame(
      `Last night in the ${space.type === "greenhouse" ? "greenhouse" : space.name.toLowerCase()}`,
      `Step 3 of ${total} · ${space.name}`,
      <div className="flex flex-col gap-4 px-8 pt-3">
        <p className="text-[17px] leading-[1.6] text-ink-body">Read by the sensor. Nothing to type.</p>
        <p className="font-mincho text-[30px] leading-tight">
          {deg(lastNight.low, units)} coldest, at {clockWords(lastNight.lowAt)}.
        </p>
        {outsideLow !== null ? <p className="text-[17px] text-ink-body">Outside it was {deg(outsideLow, units)}.</p> : null}
        <HistoryLine points={lastNight.points} band={[5, 15]} from={lastNight.from} to={lastNight.to} label={`Last night's temperature, coldest ${deg(lastNight.low, units)}`} />
        <div className="flex justify-between text-[15px] text-ink-soft">
          <span>6 pm</span>
          <span>midnight</span>
          <span>9 am</span>
        </div>
        {warmer !== null && warmer !== 0 ? (
          <p className="text-[17px] leading-[1.6] text-ink-body">
            That&apos;s about {diff}° {warmer > 0 ? "warmer" : "colder"} than outside{warmer > 0 && outsideLow! <= 0 && lastNight.low > 0 ? ", which kept the frost off inside" : ""}.
          </p>
        ) : null}
      </div>,
      <Button disabled={busy} onClick={() => void finish(false)}>
        Use this
      </Button>
    );
  }
  const lo = low ?? toUnits(2, units);
  const hi = high ?? toUnits(9, units);
  return frame(
    "How cold does it get in there?",
    `Step 3 of ${total} · optional`,
    <div className="flex flex-col gap-5 px-8 pt-4">
      <p className="text-[17px] leading-[1.6] text-ink-body">If you have a min/max thermometer, type last night&apos;s reading.</p>
      <Dial value={fToC(lo, units)} units={units} />
      <div className="flex flex-col gap-2">
        <span className="text-[16px] text-ink-soft">Coldest</span>
        <Stepper label="Coldest" value={lo} display={`${lo}°`} onChange={(v) => { setLow(v); setHigh((h) => Math.max(h ?? hi, v)); }} min={units === "F" ? 0 : -20} max={units === "F" ? 100 : 40} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[16px] text-ink-soft">Warmest</span>
        <Stepper label="Warmest" value={hi} display={`${hi}°`} onChange={setHigh} min={lo} max={units === "F" ? 120 : 50} />
      </div>
      <Hitokoto>A min/max thermometer remembers the coldest and warmest since you last reset it.</Hitokoto>
    </div>,
    <>
      <Button disabled={busy} onClick={() => void finish(low !== null || high !== null)}>
        {low !== null || high !== null ? "Save reading" : "Continue"}
      </Button>
      <button type="button" disabled={busy} className="min-h-11 text-[16px] text-ink-soft" onClick={() => void finish(false)}>
        Skip, use the forecast
      </button>
    </>
  );
}
