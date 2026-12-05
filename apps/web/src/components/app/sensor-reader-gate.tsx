"use client";

import { useLiveQuery } from "dexie-react-hooks";
import dynamic from "next/dynamic";
import { useData } from "@/lib/data/provider";
import { deviceId } from "@/lib/sensors/device";

/** The reader (with the Bluetooth and home-hub code) loads only on a phone that reads a sensor. */
const SensorReader = dynamic(() => import("./sensor-reader").then((m) => m.SensorReader), { ssr: false });

/** In every app screen: the demo's pretend sensors, or this phone's own sensors, if it has any. */
export function SensorReaderGate() {
  const { db, session } = useData();
  const reads = useLiveQuery(async () => {
    if (session.kind === "demo") return true;
    const me = deviceId();
    return (await db.sensors.toArray()).some((s) => !s.deleted_at && !s.removed_on && s.reader === me);
  }, [db, session.kind]);
  return reads ? <SensorReader /> : null;
}
