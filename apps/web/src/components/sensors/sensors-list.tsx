"use client";

import { useState } from "react";
import { BackBar } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Field } from "@/components/ui/field";
import { PageLoader } from "@/components/ui/page-loader";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { getMeta, setMeta } from "@/lib/data/db";
import { useSensorHours, useSensors, useSettings, useSpaces } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { removeSensor, update } from "@/lib/data/repo";
import type { Sensor, SensorHour, Space } from "@uchibatake/core/types";
import { isoDate } from "@uchibatake/core/dates";
import { deg, toUnits } from "@uchibatake/core/forecast";
import { bluetoothHere, findSensor } from "@/lib/sensors/bluetooth";
import { deviceId } from "@/lib/sensors/device";
import { BT_KEY, rememberDevice } from "@/lib/sensors/live";
import { hourKey } from "@/lib/sensors/record";
import { brightHours, latestHours, sensorName, soilWord, stateOf, stateWords } from "@uchibatake/core/sensor-words";
import { useNow } from "@/lib/use-now";

/** SN07: the family's sensors, each state in words; then how it works and where readings go. */
export function SensorsList() {
  const sensors = useSensors();
  const spaces = useSpaces();
  const now = useNow();
  const since = hourKey(new Date(now - 26 * 3_600_000));
  const hours = useSensorHours(since);
  const [open, setOpen] = useState<string | null>(null);
  if (!sensors || !spaces || !hours) return <PageLoader back={{ href: "/settings", label: "Settings" }} />;
  const latest = latestHours(hours);
  const opened = sensors.find((s) => s.id === open);
  return (
    <div className="pb-10">
      <BackBar href="/settings" label="Settings" />
      <h1 className="rise px-8 pt-2 font-mincho text-[34px] font-normal">Sensors</h1>
      {sensors.length ? (
        <ul className="flex flex-col gap-3 px-8 pt-5">
          {sensors.map((s, i) => (
            <li key={s.id} className="rise" style={{ "--i": i + 1 } as React.CSSProperties}>
              <DeviceCard sensor={s} space={spaces.find((x) => x.id === s.space_id)} last={latest.get(s.id)} hours={hours} now={now} onOpen={() => setOpen(s.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rise px-8 pt-4 text-[17px] leading-[1.6] text-ink-body" style={{ "--i": 1 } as React.CSSProperties}>
          No sensors yet. They&apos;re optional: the forecast and your own readings do the same job.
        </p>
      )}
      <div className="rise px-8 pt-6" style={{ "--i": 2 } as React.CSSProperties}>
        <ButtonLink href="/sensors/new" variant={sensors.length ? "outline" : "primary"}>
          Add a sensor
        </ButtonLink>
      </div>
      <HowItWorks />
      <WhereReadingsGo />
      {opened ? <SensorSheet sensor={opened} space={spaces.find((x) => x.id === opened.space_id)} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function mainValue(sensor: Sensor, last: SensorHour | undefined, hours: SensorHour[], units: "C" | "F" | undefined): string {
  if (!last) return "—";
  if (sensor.kind === "air") return last.temp !== null ? deg(last.temp, units) : last.humidity !== null ? `${Math.round(last.humidity)}%` : "—";
  if (sensor.kind === "soil") return last.soil !== null ? soilWord(last.soil) : "—";
  if (sensor.kind === "light") return `${brightHours(hours, sensor.id, isoDate())} h`;
  return last.level !== null ? `${Math.round(last.level)}%` : last.ph !== null ? `pH ${last.ph.toFixed(1)}` : "—";
}

/** SN07 device card: fine, battery low, quiet (the card softens to usuzumi), removed (dashed). */
function DeviceCard({ sensor, space, last, hours, now, onOpen }: { sensor: Sensor; space: Space | undefined; last: SensorHour | undefined; hours: SensorHour[]; now: number; onOpen: () => void }) {
  const settings = useSettings();
  const state = stateOf(sensor, last, now);
  const extra = sensor.kind === "tank" && last ? [last.ph !== null ? `pH ${last.ph.toFixed(1)}` : null, last.ec !== null ? `EC ${last.ec.toFixed(1)}` : null, sensor.via === "hub" ? "via home hub" : null].filter(Boolean).join(" · ") : sensor.via === "bluetooth" ? "by Bluetooth" : "via home hub";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn("tap flex w-full items-start justify-between gap-4 rounded-[4px] p-4 text-left", state === "removed" ? "border-[1.5px] border-dashed border-rule-dash text-ink-soft" : "border border-rule bg-card", state === "quiet" && "text-ink-soft")}
    >
      <span className="flex flex-col gap-1">
        <span className="text-[17px] font-medium">{sensorName(sensor, space)}</span>
        <span className="text-[16px] leading-normal">{stateWords(sensor, last, now)}</span>
        {state !== "removed" ? <span className="text-[15px] text-ink-soft">{extra}</span> : null}
      </span>
      {state !== "removed" ? <span className="flex-none font-mincho text-[26px] leading-none">{mainValue(sensor, last, hours, settings?.units)}</span> : null}
    </button>
  );
}

/** A sensor's own drawer: where it is, calibration, and removing it (its readings stay). */
function SensorSheet({ sensor, space, onClose }: { sensor: Sensor; space: Space | undefined; onClose: () => void }) {
  const { db } = useData();
  const settings = useSettings();
  const units = settings?.units;
  const [spot, setSpot] = useState(sensor.spot ?? "");
  const [offset, setOffset] = useState(toUnits(sensor.offset_c, units) - toUnits(0, units));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const here = sensor.reader === deviceId();
  const removed = !!sensor.removed_on;
  const reconnect = async () => {
    setNote(null);
    try {
      const d = await findSensor();
      if (!d) return;
      const map = (await getMeta<Record<string, string>>(db, BT_KEY)) ?? {};
      await setMeta(db, BT_KEY, { ...map, [sensor.id]: d.id });
      rememberDevice(d);
      setNote("Found it. Readings will come in while the app is open near it.");
    } catch {
      setNote("We couldn't find it. Is it close by and switched on?");
    }
  };
  return (
    <Sheet open onClose={onClose} title={sensorName(sensor, space)}>
      <div className="flex flex-col gap-5 px-8 pb-[34px] pt-3">
        {removed ? (
          <p className="text-[17px] leading-[1.6] text-ink-body">Removed. Its readings stay with the space and in your export.</p>
        ) : (
          <>
            <p className="text-[16px] leading-normal text-ink-soft">
              {sensor.via === "hub" ? "Read from your home hub" : "Read by Bluetooth"}
              {here ? ", by this phone, while the app is open." : ", by another phone in the family."}
            </p>
            <Field label="Where in it" value={spot} onChange={(e) => setSpot(e.target.value)} maxLength={40} placeholder="by the tomatoes" />
            {sensor.kind === "air" ? (
              <div className="flex flex-col gap-2">
                <span className="text-[16px] text-ink-soft">Correction to its temperature</span>
                <Stepper label="Correction" value={offset} display={`${offset > 0 ? "+" : offset < 0 ? "−" : ""}${Math.abs(offset)}°`} onChange={setOffset} min={-10} max={10} size="small" />
              </div>
            ) : null}
            {here && sensor.via === "bluetooth" && bluetoothHere() ? (
              <button type="button" onClick={() => void reconnect()} className="tap inline-flex min-h-11 items-center self-start text-[16px] underline underline-offset-4">
                Reconnect
              </button>
            ) : null}
            {note ? (
              <p role="status" className="text-[16px] text-ink-soft">
                {note}
              </p>
            ) : null}
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const offsetC = units === "F" ? Math.round(((offset * 5) / 9) * 10) / 10 : offset;
                  await update(db.sensors, sensor.id, { spot: spot.trim() || null, offset_c: offsetC });
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save
            </Button>
            <button
              type="button"
              disabled={busy}
              className="min-h-11 text-[16px] text-ink-soft"
              onClick={async () => {
                setBusy(true);
                try {
                  await removeSensor(db, sensor.id, isoDate());
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
            >
              Remove this sensor
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** 仕組み: how shelter and sensors change what we suggest. */
function HowItWorks() {
  const steps: [string, string][] = [
    ["Your place.", "Frost dates and 30 years of local temperatures give the outside season, before anything else is known."],
    ["Your shelter.", "Each protection adds a sourced range of weeks (for example, RHS on cold frames). With no source we say “We don't know how much this helps yet” and add nothing."],
    ["What you see.", "Without a sensor, the forecast drives notices, and your typed min/max readings nudge them (“4° warmer than outside”). With a sensor, its readings add notices of their own, and the forecast warns of what's coming."],
    ["You do it.", "The app suggests and the family acts. Nothing is ever switched by the app. If a sensor goes quiet, we fall back to the forecast and say so."],
  ];
  return (
    <section aria-label="How it works" className="rise px-8 pt-11" style={{ "--i": 3 } as React.CSSProperties}>
      <h2 className="font-mincho text-[24px] font-normal">How shelter and sensors change what we suggest</h2>
      <ol className="flex flex-col pt-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-4 border-t border-rule py-3.5 last:border-b">
            <span aria-hidden className="w-6 flex-none font-mincho text-[22px] leading-tight">
              {"一二三四"[i]}
            </span>
            <span className="text-[16px] leading-normal text-ink-body">
              <span className="font-medium text-ink">{t}</span> {d}
            </span>
          </li>
        ))}
      </ol>
      <p className="pt-3 text-[15px] leading-normal text-ink-soft">The same words and the same jobs in both modes, so adding or removing a sensor never means learning anything new.</p>
    </section>
  );
}

/** Where your readings go (in setup and Settings): each line true of the code. */
export function WhereReadingsGo() {
  const rows: [string, string][] = [
    ["Typed in", "Kept on this phone."],
    ["Bluetooth", "Read and kept by this phone."],
    ["Home hub", "Your hub holds them, at home. This phone fetches them from there; the hub's address and key stay on this phone."],
    ["Family phones", "Every reading goes to the family's other phones only if field sharing is on."],
    ["Export", "Includes every reading, alongside your journal and harvests."],
  ];
  return (
    <section aria-label="Where your readings go" className="rise px-8 pt-10" style={{ "--i": 4 } as React.CSSProperties}>
      <h2 className="text-[15px] font-normal uppercase tracking-[.16em] text-ink-soft">Where your readings go</h2>
      <dl className="flex flex-col pt-2">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[120px_1fr] gap-3 border-t border-rule py-3 last:border-b">
            <dt className="text-[16px] text-ink-soft">{k}</dt>
            <dd className="text-[16px] leading-normal">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
