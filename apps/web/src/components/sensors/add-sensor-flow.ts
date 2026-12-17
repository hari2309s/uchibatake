import type { Hub, HubState } from "@uchibatake/core/hub";
import { toUnits } from "@uchibatake/core/forecast";
import type { SensorKind, SensorValue, SensorVia } from "@uchibatake/core/types";
import type { BtDevice } from "@/lib/sensors/bluetooth";
import type { Sample } from "@/lib/sensors/record";

/*
 * The add-a-sensor wizard (SN01–SN06) as one state and the moves between its steps, kept apart
 * from the screens so the order of steps (and what Back does) is tested on its own.
 */

export type Step = "kind" | "via" | "hub" | "pick" | "bluetooth" | "typed" | "name" | "place" | "calibrate";
export type Via = SensorVia | "typed";

export interface Wizard {
  step: Step;
  kind: SensorKind | null;
  via: Via | null;
  spaceId: string | null;
  spot: string;
  /** The home hub: what's typed, what's saved, and what it can see. */
  hubUrl: string;
  hubToken: string;
  hub: Hub | null;
  states: HubState[] | null;
  entities: Partial<Record<SensorValue | "battery", string>>;
  /** Bluetooth: the sensor found nearby, and whether looking found nothing. */
  device: BtDevice | null;
  notFound: boolean;
  /** Its first reading, whichever way it came. */
  first: Sample | null;
  /** The family's own thermometer, in their units (calibration). */
  theirs: number | null;
  trouble: string | null;
  looking: boolean;
  busy: boolean;
  typing: boolean;
}

export type Move =
  | { t: "set"; patch: Partial<Omit<Wizard, "step">> }
  | { t: "go"; step: Step }
  | { t: "back" }
  /** After choosing how it connects. */
  | { t: "connect" }
  /** A hub or Bluetooth that won't come: type readings in instead. */
  | { t: "type-instead" };

export function startWizard(spaceId: string | null): Wizard {
  return { step: "kind", kind: null, via: null, spaceId, spot: "", hubUrl: "", hubToken: "", hub: null, states: null, entities: {}, device: null, notFound: false, first: null, theirs: null, trouble: null, looking: false, busy: false, typing: false };
}

/** Where "how it connects" leads. */
const connectStep = (w: Wizard): Step => (w.via === "hub" ? (w.states ? "pick" : "hub") : w.via === "bluetooth" ? "bluetooth" : "typed");

/** The steps this sensor goes through, in order (for the progress line and Back). */
export function stepsOf(w: Wizard): Step[] {
  return ["kind", "via", connectStep(w), ...(w.via === "typed" ? [] : (["name", "place"] as Step[])), ...(w.kind === "air" && w.via !== "typed" ? (["calibrate"] as Step[]) : [])];
}

export function wizard(w: Wizard, m: Move): Wizard {
  switch (m.t) {
    case "set":
      return { ...w, ...m.patch };
    case "go":
      return { ...w, step: m.step };
    case "connect":
      return { ...w, trouble: null, step: connectStep(w) };
    case "type-instead":
      return { ...w, via: "typed", step: "typed" };
    case "back": {
      // From choosing the hub's sensor: back to the hub, to look again.
      if (w.step === "pick") return { ...w, trouble: null, states: null, step: "hub" };
      const steps = stepsOf(w);
      const i = steps.indexOf(w.step);
      return i > 0 ? { ...w, trouble: null, step: steps[i - 1] } : { ...w, trouble: null };
    }
  }
}

/**
 * SN06: the sensor's reading and the family's thermometer, both in their units, and what to add to
 * the sensor's readings from now on, in °C (rounded to a tenth for Fahrenheit).
 */
export function calibration(sensorC: number, theirs: number | null, units: "C" | "F") {
  const said = toUnits(sensorC, units);
  const yours = theirs ?? said;
  const diff = yours - said;
  const offsetC = units === "F" ? Math.round(((diff * 5) / 9) * 10) / 10 : diff;
  return { said, yours, diff, offsetC };
}
