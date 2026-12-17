"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { getMeta } from "@/lib/data/db";
import { useData } from "@/lib/data/provider";
import type { Sensor } from "@uchibatake/core/types";
import { useForecastState } from "@/lib/forecast-context";
import { knownSensor, watchSensor, type BtDevice } from "@/lib/sensors/bluetooth";
import { deviceId } from "@/lib/sensors/device";
import { reportedAt, valueOf, type Hub, type HubState } from "@uchibatake/core/hub";
import { hubFor, hubStates, hubWithAll, knownHubs } from "@/lib/sensors/hub";
import { QUIET_MS } from "@uchibatake/core/sensor-words";
import { BT_KEY, deviceFor, onDevices } from "@/lib/sensors/live";
import { recordSample, type Sample } from "@/lib/sensors/record";

const HUB_EVERY_MS = 5 * 60_000;
const BT_EVERY_MS = 60_000;
const BT_RETRY_MS = 60_000;

/**
 * While the app is open, this phone reads the sensors it connected: the home
 * hub every five minutes (and when the app comes back to the front), Bluetooth
 * sensors as they send. Other phones in the family see the readings through
 * sharing. The demo has no real sensors: its pretend ones get a new reading
 * every five minutes instead.
 */
export function SensorReader() {
  const { db, session } = useData();
  const { forecast } = useForecastState();
  const me = useRef<string | null>(null);
  const mine = useLiveQuery(async () => {
    me.current ??= deviceId();
    return (await db.sensors.toArray()).filter((s) => !s.deleted_at && !s.removed_on && s.reader === me.current);
  }, [db]);
  const outside = useRef<number | null>(null);
  const lo = forecast?.days[0]?.lo ?? null;
  useEffect(() => {
    outside.current = lo;
  }, [lo]);
  const hubSensors = (mine ?? []).filter((s) => s.via === "hub");
  const btSensors = (mine ?? []).filter((s) => s.via === "bluetooth");
  const hubKey = hubSensors.map((s) => `${s.id}:${s.updated_at}`).join(",");
  const demo = session.kind === "demo";

  useEffect(() => {
    if (!demo) return;
    // The demo's pretend sensors (and the story they belong to) load only in the demo; quiet while hidden.
    const tick = () => {
      if (document.visibilityState === "visible")
        void import("@/lib/demo/sensors")
          .then(({ demoTick }) => demoTick(db))
          .catch(() => undefined); // offline before it was kept: the next tick tries again
    };
    tick();
    const t = setInterval(tick, HUB_EVERY_MS);
    return () => clearInterval(t);
  }, [db, demo]);

  useEffect(() => {
    if (demo || !hubSensors.length) return;
    let running = false;
    const ctrl = new AbortController();
    const run = async () => {
      if (running || document.visibilityState !== "visible") return;
      running = true;
      try {
        // One fetch per hub (a phone may know more than one). Null: out of reach just now.
        const statesOf = new Map<string, HubState[] | null>();
        const fetchStates = async (hub: Hub) => {
          if (!statesOf.has(hub.url)) statesOf.set(hub.url, await hubStates(hub, ctrl.signal).catch(() => null));
          return statesOf.get(hub.url)!;
        };
        const byHub = new Map<string, { hub: Hub; sensors: Sensor[] }>();
        const add = (hub: Hub, s: Sensor) => byHub.set(hub.url, { hub, sensors: [...(byHub.get(hub.url)?.sensors ?? []), s] });
        const unplaced: Sensor[] = [];
        for (const s of hubSensors) {
          const hub = await hubFor(db, s.hub);
          if (hub) add(hub, s);
          else if (!s.hub) unplaced.push(s);
        }
        // Sensors without their hub's address (it stays on this phone, and an older build may have
        // lost it): the one hub this phone knows that has all their entities, kept for next time.
        if (unplaced.length) {
          const known = await knownHubs(db);
          for (const h of known) await fetchStates(h);
          for (const s of unplaced) {
            const url = hubWithAll(s.entities, statesOf);
            const hub = known.find((h) => h.url === url);
            if (!hub) continue;
            add(hub, s);
            // Only this phone's own field: nothing to share on, so no new stamp.
            await db.sensors.update(s.id, { hub: hub.url });
          }
        }
        for (const { hub, sensors } of byHub.values()) {
          const states = await fetchStates(hub);
          // This hub is out of reach just now: its sensors go quiet, and the app goes on with the forecast.
          if (!states) continue;
          const byId = new Map<string, HubState>(states.map((s) => [s.entity_id, s]));
          const now = Date.now();
          for (const s of sensors) {
            const sample: Sample = {};
            let at = 0;
            for (const [k, entity] of Object.entries(s.entities) as [keyof Sample, string][]) {
              const st = byId.get(entity);
              const when = reportedAt(st) ?? now;
              // A value the device hasn't sent for a while is old, not new: leave it out, so the sensor goes quiet.
              if (now - when > QUIET_MS) continue;
              sample[k] = valueOf(st, k);
              at = Math.max(at, when);
            }
            if (Object.values(sample).some((v) => v !== null && v !== undefined)) await recordSample(db, s, sample, outside.current, new Date(Math.min(at, now)));
          }
        }
      } finally {
        running = false;
      }
    };
    void run();
    const t = setInterval(run, HUB_EVERY_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      ctrl.abort();
      clearInterval(t);
      document.removeEventListener("visibilitychange", run);
    };
    // hubKey stands for the sensors (ids and edits).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, demo, hubKey]);

  return demo ? null : (
    <>
      {btSensors.map((s) => (
        <BluetoothWatch key={s.id} sensor={s} outside={outside} />
      ))}
    </>
  );
}

/** One Bluetooth sensor: connects when the phone can reach it, records at most once a minute. */
function BluetoothWatch({ sensor, outside }: { sensor: Sensor; outside: React.RefObject<number | null> }) {
  const { db } = useData();
  const [tick, setTick] = useState(0);
  const current = useRef(sensor);
  useEffect(() => {
    current.current = sensor;
  }, [sensor]);
  useEffect(() => onDevices(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    let lastAt = 0;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let device: BtDevice | null = null;
    // Out of range or switched off: try again in a minute (quiet until then).
    const again = () => {
      if (cancelled || retry) return;
      retry = setTimeout(() => {
        retry = null;
        setTick((n) => n + 1);
      }, BT_RETRY_MS);
    };
    const onGone = () => {
      stop?.();
      stop = null;
      again();
    };
    (async () => {
      const map = (await getMeta<Record<string, string>>(db, BT_KEY)) ?? {};
      const id = map[sensor.id];
      if (!id) return;
      device = deviceFor(id) ?? (await knownSensor(id));
      if (!device || cancelled) return;
      device.addEventListener("gattserverdisconnected", onGone);
      try {
        const s = await watchSensor(device, (sample) => {
          if (Date.now() - lastAt < BT_EVERY_MS) return;
          lastAt = Date.now();
          void recordSample(db, current.current, sample, outside.current);
        });
        if (cancelled) s();
        else stop = s;
      } catch {
        again();
      }
    })();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      device?.removeEventListener("gattserverdisconnected", onGone);
      stop?.();
    };
    // Reconnects only for another sensor or a newly found device (not for each edit to the row).
  }, [db, sensor.id, outside, tick]);
  return null;
}
