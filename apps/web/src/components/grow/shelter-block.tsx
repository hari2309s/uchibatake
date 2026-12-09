"use client";

import { protectionById } from "@uchibatake/content";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { useMembers, useReadings, useSettings } from "@/lib/data/hooks";
import { meOf } from "@/lib/data/me";
import { useData } from "@/lib/data/provider";
import { addReading } from "@/lib/data/repo";
import type { Reading, Space } from "@uchibatake/core/types";
import { deg, toUnits } from "@uchibatake/core/forecast";
import { useForecastState } from "@/lib/forecast-context";
import { finishedReadings, shelterWords, warmerBy } from "@uchibatake/core/microclimate";
import { addDays, isoDate } from "@uchibatake/core/dates";
import { useNow } from "@/lib/use-now";
import { fToC } from "./shared";
import { Dial } from "./sheltered-year";

/** MC07a on a space's page: its shelter, the last reading (who typed it, when), one plain comparison, and "Add a reading". */
export function ShelterBlock({ space }: { space: Space }) {
  const now = useNow();
  const all = useReadings(space.id);
  const readings = useMemo(() => (all ? finishedReadings(all, now) : undefined), [all, now]);
  const members = useMembers();
  const settings = useSettings();
  const [adding, setAdding] = useState(false);
  const words = shelterWords(space);
  const last = readings?.[0];
  const warm = warmerBy(readings ?? []);
  const who = (r: Reading) => members?.find((m) => m.id === r.by)?.name;
  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long" });
  const first = space.shelter?.protections.map(protectionById)[0]?.name.toLowerCase() ?? (space.greenhouse ? "greenhouse" : "space");
  const units = settings?.units;
  return (
    <section aria-label="Sheltered" className="rise px-8 pt-[30px]" style={{ "--i": 2 } as React.CSSProperties}>
      {words ? (
        <>
          <h2 className="text-[15px] font-normal uppercase tracking-[.16em] text-ink-soft">Sheltered</h2>
          <p className="pt-2 text-[17px] leading-normal">{words}</p>
        </>
      ) : null}
      {last ? (
        <div className="mt-4 border-t border-rule pt-3.5">
          <span className="text-[15px] text-ink-soft">
            Last reading · {last.source === "typed" ? `typed by ${who(last) ?? "you"}, ${day(last.on)}` : `from the sensor, ${day(addDays(last.on, -1))} night`}
          </span>
          <div className="flex gap-10 pt-2">
            {last.low !== null ? (
              <span className="flex flex-col">
                <span className="text-[15px] text-ink-soft">Coldest</span>
                <span className="font-mincho text-[30px] leading-tight">{deg(last.low, units)}</span>
              </span>
            ) : null}
            {last.high !== null ? (
              <span className="flex flex-col">
                <span className="text-[15px] text-ink-soft">Warmest</span>
                <span className="font-mincho text-[30px] leading-tight">{deg(last.high, units)}</span>
              </span>
            ) : null}
          </div>
          {warm !== null && warm !== 0 ? (
            <p className="pt-2 text-[16px] text-ink-body">
              Your {first} was about {Math.abs(toUnits(warm, units) - toUnits(0, units))}° {warm > 0 ? "warmer" : "colder"} than outside lately.
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-x-6 pt-2">
        <button type="button" onClick={() => setAdding(true)} className="tap inline-flex min-h-11 items-center text-[16px] font-medium underline underline-offset-4">
          Add a reading
        </button>
        <Link href={`/spaces/${space.id}/grow`} className="tap inline-flex min-h-11 items-center text-[16px] text-ink-soft underline underline-offset-4">
          Grow all year ›
        </Link>
      </div>
      <ReadingSheet space={space} open={adding} onClose={() => setAdding(false)} />
    </section>
  );
}

/** "Add a reading": coldest and warmest since the thermometer was last reset. */
export function ReadingSheet({ space, open, onClose }: { space: Space; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Add a reading">
      {open ? <ReadingForm space={space} onDone={onClose} /> : null}
    </Sheet>
  );
}

function ReadingForm({ space, onDone }: { space: Space; onDone: () => void }) {
  const { db, session } = useData();
  const settings = useSettings();
  const members = useMembers();
  const { forecast } = useForecastState();
  const units = settings?.units;
  const [lo, setLo] = useState(toUnits(2, units));
  const [hi, setHi] = useState(toUnits(9, units));
  const [busy, setBusy] = useState(false);
  const me = meOf(members, session);
  return (
    <div className="flex flex-col gap-5 px-8 pb-[34px] pt-3">
      <p className="text-[17px] leading-[1.6] text-ink-body">From the min/max thermometer in the {space.name.toLowerCase()}, since it was last reset.</p>
      <Dial value={fToC(lo, units)} units={units} />
      <div className="flex flex-col gap-2">
        <span className="text-[16px] text-ink-soft">Coldest</span>
        <Stepper label="Coldest" value={lo} display={`${lo}°`} onChange={(v) => { setLo(v); setHi((h) => Math.max(h, v)); }} min={units === "F" ? 0 : -20} max={units === "F" ? 100 : 40} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[16px] text-ink-soft">Warmest</span>
        <Stepper label="Warmest" value={hi} display={`${hi}°`} onChange={setHi} min={lo} max={units === "F" ? 120 : 50} />
      </div>
      <Button
        disabled={busy}
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          try {
            await addReading(db, { space_id: space.id, on: isoDate(), low: fToC(lo, units), high: fToC(hi, units), outside_low: forecast?.days[0]?.lo ?? null, by: me?.id ?? null, source: "typed" });
            onDone();
          } finally {
            setBusy(false);
          }
        }}
      >
        Save reading
      </Button>
    </div>
  );
}
