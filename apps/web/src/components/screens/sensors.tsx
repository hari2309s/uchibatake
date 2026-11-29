"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BackBar, CloseButton, Progress } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { ChoiceList } from "@/components/ui/choice";
import { cn } from "@/components/ui/cn";
import { InkDropLoader } from "@/components/ui/enso";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { PageLoader } from "@/components/ui/page-loader";
import { Seal } from "@/components/ui/seal";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { getMeta, setMeta } from "@/lib/data/db";
import { useSensorHours, useSensors, useSettings, useSpaces } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { addSensor, removeSensor, update } from "@/lib/data/repo";
import type { Sensor, SensorHour, SensorKind, SensorValue, SensorVia, Space } from "@/lib/data/types";
import { isoDate } from "@/lib/dates";
import { deg, toUnits } from "@/lib/forecast";
import { useForecastState } from "@/lib/forecast-context";
import { bluetoothHere, findSensor, watchSensor, type AirSample, type BtDevice } from "@/lib/sensors/bluetooth";
import { deviceId } from "@/lib/sensors/device";
import { blockedByHttps, candidates, checkHub, getHub, guessEntities, HubError, hubStates, nameOf, normaliseUrl, setHub, valueOf, VALUES_FOR, type Hub, type HubProblem, type HubState } from "@/lib/sensors/hub";
import { BT_KEY, rememberDevice } from "@/lib/sensors/live";
import { hourKey, recordSample, type Sample } from "@/lib/sensors/record";
import { agoWords, brightHours, clockWords, humidityWord, KIND_WORDS, latestHours, phWord, sensorName, sensorNotices, soilWord, stateOf, stateWords, tempWord } from "@/lib/sensors/words";
import { NoticeRow, type NoticeKind } from "@/components/ui/notice";
import { isIndoors } from "@/lib/space-words";
import { useNow } from "@/lib/use-now";
import { ReadingSheet } from "./grow";

/*
 * Sensors (SN01–SN07, MC07b). Optional: everything works without them, and
 * the words and jobs are the same either way. Readings come from the family's
 * home hub (Home Assistant) or a Bluetooth sensor near this phone; typed
 * readings always work. Nothing is ever switched by the app.
 */

const VALUE_WORDS: Record<SensorValue | "battery", string> = { temp: "Temperature", humidity: "Humidity", soil: "Soil moisture", lux: "Light", ph: "pH", ec: "Feed strength (EC)", level: "Tank level", battery: "Battery" };

/** Ink drawings for the kinds of sensor (SN01), on card paper. */
function KindDrawing({ kind }: { kind: SensorKind }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, pathLength: 1, className: "draw" };
  return (
    <span className="flex h-14 w-14 items-center justify-center rounded-[4px] bg-card">
      <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden className="text-ink">
        {kind === "air" ? (
          <>
            <path {...p} d="M17 8 a3 3 0 0 1 6 0 V24 a6 6 0 1 1 -6 0 Z" />
            <path {...p} d="M20 16 V27" style={{ animationDelay: "250ms" }} />
          </>
        ) : kind === "soil" ? (
          <>
            <path {...p} d="M4 26 H36" />
            <path {...p} d="M20 6 V34 M16 30 L20 34 L24 30" style={{ animationDelay: "250ms" }} />
            <path {...p} d="M8 31 h2 M28 32 h3" style={{ animationDelay: "400ms" }} />
          </>
        ) : kind === "light" ? (
          <>
            <circle {...p} cx="20" cy="20" r="6" />
            <path {...p} d="M20 5 V9 M20 31 V35 M5 20 H9 M31 20 H35 M9.5 9.5 l2.8 2.8 M27.7 27.7 l2.8 2.8 M9.5 30.5 l2.8 -2.8 M27.7 12.3 l2.8 -2.8" style={{ animationDelay: "250ms" }} />
          </>
        ) : (
          <>
            <path {...p} d="M8 10 V32 H32 V10" />
            <path {...p} d="M8 20 Q14 17 20 20 T32 20" style={{ animationDelay: "250ms" }} />
          </>
        )}
      </svg>
    </span>
  );
}

const HUB_TROUBLE: Record<HubProblem, string> = {
  address: "From here, your hub needs an https address (for example, your Home Assistant Cloud address).",
  unreachable: "We couldn't reach your hub. Is the address right, and is the hub on? It also needs to let this app in: in Home Assistant, add this app's address under Settings › System › Network › CORS allowed origins.",
  key: "Your hub didn't take the key. Make a new long-lived access token in your Home Assistant profile, under Security, and paste it here.",
  other: "Your hub answered, but not in the way we expected. Try again in a moment.",
};

/** SN04: where to put it, by space and kind. */
function placementRules(space: Space, kind: SensorKind): { title: string; rules: string[]; note?: string } {
  const where = space.type === "greenhouse" ? "in the greenhouse" : `in the ${space.name.toLowerCase()}`;
  if (kind === "tank") return { title: `Where to put it ${where}`, rules: ["In the tank, below the lowest water line.", "Away from where the pump stirs the water.", "Rinse the probe when you change the water."] };
  const rules =
    space.type === "greenhouse"
      ? ["At plant height, in the shade of the leaves.", "Out of direct sun, or it reads too warm.", "Away from the door and any heater."]
      : isIndoors(space)
        ? ["At plant height, among the leaves.", "Out of direct sun and the grow light's glare, or it reads too warm.", "Away from radiators and the window glass."]
        : ["At plant height, in the shade of the leaves.", "Out of direct sun, or it reads too warm.", "Out of the rain, unless it says it's made for outdoors."];
  return { title: `Where to put it ${where}`, rules: kind === "light" ? ["Where the leaves are, facing the light.", "Not shaded by a pot or the frame.", "Wipe it now and then; dust reads as shade."] : rules, note: kind === "soil" ? "A soil probe goes into the root zone, about a finger deep." : undefined };
}

type Step = "kind" | "via" | "hub" | "pick" | "bluetooth" | "typed" | "name" | "place" | "calibrate";

/** SN01–SN06: add a sensor (?space=<id> starts in that space). */
export function AddSensor() {
  const { db, session } = useData();
  const router = useRouter();
  const params = useSearchParams();
  const spaces = useSpaces();
  const settings = useSettings();
  const { forecast } = useForecastState();
  const [step, setStep] = useState<Step>("kind");
  const [kind, setKind] = useState<SensorKind | null>(null);
  const [via, setVia] = useState<SensorVia | "typed" | null>(null);
  const [spaceId, setSpaceId] = useState<string | null>(params.get("space"));
  const [spot, setSpot] = useState("");
  // Hub
  const [hubUrl, setHubUrl] = useState("");
  const [hubToken, setHubToken] = useState("");
  const [hub, setHubState] = useState<Hub | null>(null);
  const [states, setStates] = useState<HubState[] | null>(null);
  const [entities, setEntities] = useState<Partial<Record<SensorValue | "battery", string>>>({});
  const [trouble, setTrouble] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  // Bluetooth
  const [device, setDevice] = useState<BtDevice | null>(null);
  const [first, setFirst] = useState<Sample | null>(null);
  const [notFound, setNotFound] = useState(false);
  // Calibration (in the family's units)
  const [theirs, setTheirs] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    void getHub(db).then((h) => {
      if (!h) return;
      setHubState(h);
      setHubUrl(h.url);
    });
  }, [db]);

  if (!spaces || !settings) return <PageLoader />;
  const units = settings.units;
  const space = spaces.find((s) => s.id === spaceId);
  const demo = session.kind === "demo";
  const flow: Step[] = ["kind", "via", via === "hub" ? (states ? "pick" : "hub") : via === "bluetooth" ? "bluetooth" : "typed", ...(via === "typed" ? [] : (["name", "place"] as Step[])), ...(kind === "air" && via !== "typed" ? (["calibrate"] as Step[]) : [])];
  const at = Math.max(1, flow.indexOf(step) + 1);
  const total = flow.length;
  const back = () => {
    const i = flow.indexOf(step);
    setTrouble(null);
    if (step === "pick") {
      setStates(null);
      setStep("hub");
    } else if (i > 0) setStep(flow[i - 1]);
  };
  const close = spaceId ? `/spaces/${spaceId}` : "/sensors";
  const sensorTemp = typeof first?.temp === "number" ? first.temp : null;

  const frame = (title: string, body: React.ReactNode, action?: React.ReactNode, eyebrow?: string) => (
    <div className="flex min-h-dvh flex-col">
      <div className="flex h-12 items-center justify-between pl-3 pr-5">
        {step === "kind" ? (
          <span className="pl-5">
            <Progress total={total} current={at} />
          </span>
        ) : (
          <button type="button" onClick={back} className="flex min-h-11 items-center gap-1.5 px-2 text-[17px]">
            <span aria-hidden className="text-[22px] leading-none">
              ‹
            </span>
            Back
          </button>
        )}
        <CloseButton href={close} />
      </div>
      <div key={step} className="page-enter flex flex-col">
        <div className="flex flex-col gap-2 px-8 pt-4">
          {eyebrow ? <span className="text-[16px] text-ink-soft">{eyebrow}</span> : null}
          <h1 className="font-mincho text-[30px] font-normal leading-[1.2]">{title}</h1>
        </div>
        {body}
      </div>
      {action ? <div className="washi sticky bottom-0 z-10 mt-auto flex flex-col gap-2.5 px-8 pb-[34px] pt-5">{action}</div> : null}
    </div>
  );

  const loadStates = async (h: Hub) => {
    setLooking(true);
    setTrouble(null);
    try {
      await checkHub(h);
      const all = await hubStates(h);
      await setHub(db, h);
      setHubState(h);
      const main = candidates(all, VALUES_FOR[kind!][0]);
      setStates(all);
      setEntities(main[0] ? guessEntities(all, kind!, main[0].entity_id) : {});
      setStep("pick");
    } catch (e) {
      setTrouble(HUB_TROUBLE[e instanceof HubError ? e.problem : "other"]);
    } finally {
      setLooking(false);
    }
  };

  const save = async (offsetC: number) => {
    if (!space || !kind || (via !== "hub" && via !== "bluetooth") || busy) return;
    setBusy(true);
    try {
      const s = await addSensor(db, { space_id: space.id, kind, via, spot: spot.trim() || null, entities: via === "hub" ? entities : {}, hub: via === "hub" ? (hub?.url ?? null) : null, reader: deviceId(), offset_c: offsetC, removed_on: null });
      if (via === "bluetooth" && device) {
        const map = (await getMeta<Record<string, string>>(db, BT_KEY)) ?? {};
        await setMeta(db, BT_KEY, { ...map, [s.id]: device.id });
        rememberDevice(device);
      }
      if (first) await recordSample(db, s, first, forecast?.days[0]?.lo ?? null);
      router.replace(`/spaces/${space.id}`);
    } finally {
      setBusy(false);
    }
  };

  if (step === "kind")
    return frame(
      "What kind of sensor?",
      <div className="flex flex-col gap-4 px-8 pt-3">
        <p className="text-[17px] leading-[1.6] text-ink-body">Sensors are optional. Everything works without them.</p>
        <ChoiceList
          legend="Kind of sensor"
          hideLegend
          variant="card"
          multiple={false}
          value={kind ? [kind] : []}
          onChange={([k]) => setKind(k)}
          options={(Object.keys(KIND_WORDS) as SensorKind[]).map((k) => ({ value: k, label: KIND_WORDS[k].name, hint: KIND_WORDS[k].line, leading: <KindDrawing kind={k} /> }))}
        />
      </div>,
      <Button disabled={!kind} onClick={() => setStep("via")}>
        Continue
      </Button>
    );

  if (!kind) return <PageLoader />;

  if (step === "via") {
    const btOk = kind === "air" && bluetoothHere();
    const typedOk = kind === "air" || kind === "tank";
    return frame(
      "How should it talk to us?",
      <div className="flex flex-col gap-4 px-8 pt-3">
        <ChoiceList
          legend="How it connects"
          hideLegend
          variant="card"
          multiple={false}
          value={via ? [via] : []}
          onChange={([v]) => setVia(v)}
          options={[
            { value: "hub" as const, label: "Through your home hub", hint: "For example Home Assistant. Readings stay in your home and come to this phone from your hub. Sensors from makers like SwitchBot can join your hub first." },
            { value: "bluetooth" as const, label: "Nearby, by Bluetooth", hint: kind !== "air" ? "For temperature and humidity sensors only." : btOk ? "This phone reads it while the app is open nearby, and keeps the readings. Android and Chrome only, and not on iPhone yet." : "Not in this browser. Android and Chrome only, and not on iPhone yet.", disabled: !btOk },
            { value: "typed" as const, label: "Type readings in yourself", hint: typedOk ? "Always there. Kept on this phone." : "Nothing to type for this one: a finger in the soil, or the sun check when you set up a space, does the same job.", disabled: !typedOk },
          ]}
        />
        <p className="text-[15px] leading-normal text-ink-soft">Readings only reach the family&apos;s other phones if field sharing is on.</p>
      </div>,
      <Button
        disabled={!via}
        onClick={() => {
          setTrouble(null);
          setStep(via === "hub" ? (states ? "pick" : "hub") : via === "bluetooth" ? "bluetooth" : "typed");
        }}
      >
        Continue
      </Button>
    );
  }

  if ((step === "hub" || step === "pick" || step === "bluetooth") && demo)
    return frame(
      "Sensors in the demo",
      <div className="flex flex-col gap-4 px-8 pt-4">
        <p className="text-[17px] leading-[1.6] text-ink-body">The demo&apos;s sensors are pretend, so there&apos;s nothing to connect here. Start your own field to link a real one.</p>
      </div>,
      <ButtonLink href={close} variant="outline">
        Back to the demo
      </ButtonLink>
    );

  if (step === "hub") {
    if (looking)
      return frame(
        "Looking for it…",
        <div className="flex flex-col items-center gap-4 px-8 pt-10">
          <InkDropLoader label="Looking for your hub" />
          <p className="text-[17px] text-ink-body">Asking your hub what it can see.</p>
        </div>
      );
    const url = normaliseUrl(hubUrl);
    return frame(
      "Link your home hub",
      <div className="flex flex-col gap-5 px-8 pt-3">
        <p className="text-[17px] leading-[1.6] text-ink-body">Your Home Assistant&apos;s address, and a key from it. Both stay on this phone.</p>
        <Field label="Hub address" placeholder="https://home.example.com" inputMode="url" autoComplete="url" value={hubUrl} onChange={(e) => setHubUrl(e.target.value)} />
        <Field label="Key (long-lived access token)" type="password" autoComplete="off" value={hubToken} onChange={(e) => setHubToken(e.target.value)} placeholder={hub ? "The saved key" : ""} />
        <Hitokoto>In Home Assistant, open your profile, then Security, and make a long-lived access token. Then add this app&apos;s address under Settings › System › Network › CORS allowed origins, so the hub lets it in.</Hitokoto>
        {url && blockedByHttps(url) ? <p className="text-[16px] leading-normal text-ink-soft">{HUB_TROUBLE.address}</p> : null}
        {trouble ? (
          <p role="status" className="text-[16px] leading-normal text-ink-body">
            {trouble}
          </p>
        ) : null}
      </div>,
      <>
        <Button disabled={!url || (!hubToken.trim() && !hub)} onClick={() => url && void loadStates({ url, token: hubToken.trim() || hub!.token })}>
          {trouble ? "Try again" : "Link the hub"}
        </Button>
        {trouble ? (
          <button type="button" className="min-h-11 text-[16px] text-ink-soft" onClick={() => {
              setVia("typed");
              setStep("typed");
            }} disabled={!(kind === "air" || kind === "tank")}>
            {kind === "air" || kind === "tank" ? "Type readings instead" : "Not now"}
          </button>
        ) : null}
      </>
    );
  }

  if (step === "pick" && states) {
    const values = VALUES_FOR[kind];
    const main = candidates(states, values[0]);
    const byId = new Map(states.map((s) => [s.entity_id, s]));
    const show = (v: SensorValue | "battery", id: string | undefined) => {
      const n = valueOf(id ? byId.get(id) : undefined, v);
      return n === null ? "no reading" : v === "temp" ? deg(n, units) : v === "lux" ? `${Math.round(n)} lux` : v === "ph" ? `pH ${n.toFixed(1)}` : v === "ec" ? `${n.toFixed(1)} mS/cm` : `${Math.round(n)}%`;
    };
    if (!main.length)
      return frame(
        "We couldn't find it.",
        <div className="flex flex-col gap-4 px-8 pt-4">
          <p className="text-[17px] leading-[1.6] text-ink-body">Your hub has no {KIND_WORDS[kind].name.toLowerCase()} sensor yet. Add it in Home Assistant first, then try again.</p>
        </div>,
        <>
          <Button onClick={() => hub && void loadStates(hub)}>Try again</Button>
          {kind === "air" || kind === "tank" ? (
            <button type="button" className="min-h-11 text-[16px] text-ink-soft" onClick={() => {
              setVia("typed");
              setStep("typed");
            }}>
              Type readings instead
            </button>
          ) : null}
        </>
      );
    const extra = [...values.slice(1), "battery" as const];
    return frame(
      "Which one is it?",
      <div className="flex flex-col gap-5 px-8 pt-3">
        <ChoiceList
          legend={VALUE_WORDS[values[0]]}
          variant="radio"
          multiple={false}
          value={entities[values[0]] ? [entities[values[0]]!] : []}
          onChange={([id]) => setEntities(guessEntities(states, kind, id))}
          options={main.map((s) => ({ value: s.entity_id, label: nameOf(s), hint: show(values[0], s.entity_id) }))}
        />
        {entities[values[0]]
          ? extra.map((v) => {
              const opts = candidates(states, v);
              if (!opts.length) return null;
              return (
                <label key={v} className="flex flex-col gap-1">
                  <span className="text-[16px] text-ink-soft">{VALUE_WORDS[v]} (optional)</span>
                  <select
                    value={entities[v] ?? ""}
                    onChange={(e) => setEntities((x) => ({ ...x, [v]: e.target.value || undefined }))}
                    className="h-[52px] border-b-[1.5px] border-ink bg-transparent font-mincho text-[17px] text-ink"
                  >
                    <option value="">None</option>
                    {opts.map((s) => (
                      <option key={s.entity_id} value={s.entity_id}>
                        {nameOf(s)} · {show(v, s.entity_id)}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })
          : null}
        {entities[values[0]] ? (
          <div className="rise flex items-center gap-3 border-t border-rule pt-4">
            <span className="text-[16px] text-ink-soft">Found it. First reading:</span>
            <span className="font-mincho text-[26px]">{show(values[0], entities[values[0]])}</span>
            <Seal kind="済" size={26} press />
          </div>
        ) : null}
      </div>,
      <Button
        disabled={!entities[values[0]]}
        onClick={() => {
          const sample: Sample = {};
          for (const [k, id] of Object.entries(entities) as [SensorValue | "battery", string][]) sample[k] = valueOf(byId.get(id), k);
          setFirst(sample);
          setStep("name");
        }}
      >
        Continue
      </Button>
    );
  }

  if (step === "bluetooth") {
    if (looking)
      return frame(
        "Looking for it…",
        <div className="flex flex-col items-center gap-4 px-8 pt-10">
          <InkDropLoader label="Looking for the sensor" />
          <p className="text-[17px] text-ink-body">Keep the phone close to the sensor.</p>
        </div>
      );
    if (device && first)
      return frame(
        "Found it.",
        <div className="rise flex flex-col gap-2 px-8 pt-6">
          <span className="text-[16px] text-ink-soft">First reading:</span>
          <span className="flex items-center gap-3">
            <span className="font-mincho text-[44px] leading-none">{typeof first.temp === "number" ? deg(first.temp, units) : "—"}</span>
            <Seal kind="済" size={30} press />
          </span>
          <span className="text-[16px] text-ink-soft">{typeof first.humidity === "number" ? `Humidity ${Math.round(first.humidity)}% · just now` : "just now"}</span>
        </div>,
        <Button onClick={() => setStep("name")}>Continue</Button>
      );
    const look = async () => {
      setNotFound(false);
      try {
        const d = await findSensor();
        if (!d) return;
        setLooking(true);
        const stop = await watchSensor(d, (s: AirSample) => setFirst(s));
        stop();
        setDevice(d);
      } catch {
        setNotFound(true);
      } finally {
        setLooking(false);
      }
    };
    return frame(
      notFound ? "We couldn't find it." : "Find it nearby",
      <div className="flex flex-col gap-4 px-8 pt-4">
        <p className="text-[17px] leading-[1.6] text-ink-body">{notFound ? "Is it close by and switched on? Some need a button held for three seconds." : "Switch the sensor on and hold the phone close. Your phone will show what it finds; choose the sensor there."}</p>
        <Hitokoto>It needs to be a sensor that shares readings the standard way (Bluetooth environmental sensing). Its box or app will say.</Hitokoto>
      </div>,
      <>
        <Button onClick={() => void look()}>{notFound ? "Try again" : "Look for it"}</Button>
        {notFound ? (
          <button type="button" className="min-h-11 text-[16px] text-ink-soft" onClick={() => {
              setVia("typed");
              setStep("typed");
            }}>
            Type readings instead
          </button>
        ) : null}
      </>
    );
  }

  if (step === "typed") {
    const fits = spaces.filter((s) => (kind === "tank" ? s.rack?.medium === "water" : true));
    return frame(
      "Which space?",
      <div className="flex flex-col gap-4 px-8 pt-3">
        <p className="text-[17px] leading-[1.6] text-ink-body">{kind === "tank" ? "The tank's level and pH go on the rack's own page." : "From a min/max thermometer: the coldest and warmest since you last reset it."}</p>
        <ChoiceList legend="Space" hideLegend variant="radio" multiple={false} value={spaceId ? [spaceId] : []} onChange={([id]) => setSpaceId(id)} options={fits.map((s) => ({ value: s.id, label: s.name }))} />
        {space && kind === "air" ? <ReadingSheet space={space} open={typing} onClose={() => {
              setTyping(false);
              router.replace(`/spaces/${space.id}`);
            }} /> : null}
      </div>,
      <Button disabled={!space} onClick={() => (kind === "tank" ? router.replace(`/spaces/${space!.id}`) : setTyping(true))}>
        {kind === "tank" ? "Open the rack" : "Add a reading"}
      </Button>
    );
  }

  if (step === "name") {
    return frame(
      "Which spot is it in?",
      <div className="flex flex-col gap-5 px-8 pt-3">
        <ChoiceList legend="Space" variant="radio" multiple={false} value={spaceId ? [spaceId] : []} onChange={([id]) => setSpaceId(id)} options={spaces.map((s) => ({ value: s.id, label: s.name }))} />
        <Field label="Where in it" placeholder="by the tomatoes" value={spot} onChange={(e) => setSpot(e.target.value)} maxLength={40} />
        {space ? <p className="text-[16px] text-ink-soft">It will show as &ldquo;{spot.trim() ? `${space.name} · ${spot.trim()}` : space.name}&rdquo;.</p> : null}
      </div>,
      <Button disabled={!space} onClick={() => setStep("place")}>
        Continue
      </Button>
    );
  }

  if (!space) return <PageLoader />;

  if (step === "place") {
    const r = placementRules(space, kind);
    return frame(
      r.title,
      <div className="flex flex-col gap-4 px-8 pt-4">
        <ol className="flex flex-col">
          {r.rules.map((t, i) => (
            <li key={t} className="rise flex gap-4 border-t border-rule py-3.5 last:border-b" style={{ "--i": i } as React.CSSProperties}>
              <span aria-hidden className="w-6 flex-none font-mincho text-[22px] leading-tight">
                {"一二三"[i]}
              </span>
              <span className="text-[17px] leading-normal">{t}</span>
            </li>
          ))}
        </ol>
        {r.note ? <p className="text-[16px] leading-normal text-ink-soft">{r.note}</p> : null}
      </div>,
      <Button disabled={busy} onClick={() => (kind === "air" && sensorTemp !== null ? setStep("calibrate") : void save(0))}>
        Placed it
      </Button>
    );
  }

  // step === "calibrate" (SN06, optional)
  const said = toUnits(sensorTemp ?? 0, units);
  const yours = theirs ?? said;
  const diff = yours - said;
  const offsetC = units === "F" ? Math.round(((diff * 5) / 9) * 10) / 10 : diff;
  return frame(
    "Does it match your thermometer?",
    <div className="flex flex-col gap-5 px-8 pt-3">
      <p className="text-[17px] leading-[1.6] text-ink-body">
        Sensor says {said}°. Yours says
      </p>
      <Stepper label="Your thermometer" value={yours} display={`${yours}°`} onChange={setTheirs} min={said - 10} max={said + 10} />
      <p className="text-[16px] text-ink-soft">{diff === 0 ? "They match. Nothing to change." : `We'll ${diff < 0 ? "take" : "add"} ${Math.abs(diff)}° ${diff < 0 ? "off" : "to"} its readings from now on.`}</p>
    </div>,
    <>
      <Button disabled={busy} onClick={() => void save(offsetC)}>
        Save
      </Button>
      <button type="button" disabled={busy} className="min-h-11 text-[16px] text-ink-soft" onClick={() => void save(0)}>
        Skip calibration
      </button>
    </>,
    "Optional"
  );
}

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

/** Mini history line: one sumi line and a soft comfort band, no grid. Labels in words, beside it. */
export function HistoryLine({ points, band, from, to, height = 90, label }: { points: { t: number; v: number }[]; band?: [number, number]; from: number; to: number; height?: number; label: string }) {
  if (points.length < 2) return null;
  const vs = points.map((p) => p.v).concat(band ?? []);
  const lo = Math.min(...vs) - 1;
  const hi = Math.max(...vs) + 1;
  const W = 320;
  const x = (t: number) => ((t - from) / (to - from)) * W;
  const y = (v: number) => height - ((v - lo) / (hi - lo)) * height;
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height} role="img" aria-label={label} preserveAspectRatio="none" className="block">
      {band ? <rect x="0" y={y(band[1])} width={W} height={Math.max(0, y(band[0]) - y(band[1]))} fill="var(--wash)" /> : null}
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="draw" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const hourTime = (h: SensorHour) => new Date(`${h.hour}:30:00`).getTime();

/** MC07b on a space's page: each sensor's reading in words, the last 24 hours, and a ひとこと. */
export function SensorBlock({ space }: { space: Space }) {
  const sensors = useSensors(space.id);
  const now = useNow();
  const since = hourKey(new Date(now - 25 * 3_600_000));
  const hours = useSensorHours(since);
  const settings = useSettings();
  const active = (sensors ?? []).filter((s) => !s.removed_on);
  if (!active.length || !hours) return null;
  const units = settings?.units;
  const latest = latestHours(hours);
  const shelteredHere = space.type === "greenhouse" || !!space.shelter?.protections.length;
  const rows: { k: string; word: string; v: string; quiet: boolean }[] = [];
  const tips: string[] = [];
  for (const s of active) {
    const last = latest.get(s.id);
    const state = stateOf(s, last, now);
    const quiet = state === "quiet";
    const q = quiet ? (last ? `quiet since ${clockWords(last.last_at)}` : "no reading yet") : null;
    const battery = state === "battery" ? "battery low" : null;
    if (state === "battery") tips.push(`Change the ${s.kind === "air" ? "" : `${s.kind} `}sensor's battery this week.`);
    if (quiet) tips.push(`The ${s.kind === "air" ? "temperature" : s.kind} sensor has gone quiet. It may be out of range, or its battery may be flat. The app goes on with the forecast.`);
    if (s.kind === "air") {
      if (!last || last.temp !== null) rows.push({ k: "Temperature", word: q ?? battery ?? tempWord(last!.temp!), v: last?.temp != null ? deg(last.temp, units) : "—", quiet });
      if (last?.humidity != null) rows.push({ k: "Humidity", word: q ?? humidityWord(last.humidity, shelteredHere), v: `${Math.round(last.humidity)}%`, quiet });
    } else if (s.kind === "soil") rows.push({ k: "Soil", word: q ?? battery ?? (last?.soil != null ? `${Math.round(last.soil)}%` : ""), v: last?.soil != null ? soilWord(last.soil) : "—", quiet });
    else if (s.kind === "light") rows.push({ k: "Light", word: q ?? battery ?? "bright hours today", v: `${brightHours(hours, s.id, isoDate())} h`, quiet });
    else {
      if (last?.level != null || !last) rows.push({ k: "Tank", word: q ?? battery ?? "left", v: last?.level != null ? `${Math.round(last.level)}%` : "—", quiet });
      if (last?.ph != null) rows.push({ k: "Water", word: q ?? phWord(last.ph), v: `pH ${last.ph.toFixed(1)}`, quiet });
      if (last?.ec != null) rows.push({ k: "Feed", word: q ?? "strength (EC)", v: last.ec.toFixed(1), quiet });
    }
  }
  // The last 24 hours, from the first air sensor that has them.
  const air = active.find((s) => s.kind === "air");
  const day = air ? hours.filter((h) => h.sensor_id === air.id && h.temp !== null) : [];
  const coldest = day.reduce<SensorHour | null>((a, h) => (h.temp_min !== null && (!a || h.temp_min < a.temp_min!) ? h : a), null);
  const warmest = day.reduce<SensorHour | null>((a, h) => (h.temp_max !== null && (!a || h.temp_max > a.temp_max!) ? h : a), null);
  const newest = active.map((s) => latest.get(s.id)?.last_at ?? 0).reduce((a, b) => Math.max(a, b), 0);
  return (
    <section aria-label="Sensors" className="rise px-8 pt-[30px]" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-normal uppercase tracking-[.16em] text-ink-soft">From the sensors</h2>
        {newest ? <span className="text-[15px] text-ink-soft">{agoWords(newest, now)}</span> : null}
      </div>
      <div className="flex flex-col pt-2">
        {rows.map((r, i) => (
          <div key={`${r.k}${i}`} className={cn("flex items-baseline justify-between gap-4 border-t border-rule py-3 last:border-b", r.quiet && "text-ink-soft")}>
            <span className="flex flex-col">
              <span className="text-[17px]">{r.k}</span>
              <span className={cn("text-[16px]", r.quiet ? "" : "text-ink-soft")}>{r.word}</span>
            </span>
            <span className="font-mincho text-[26px] leading-none">{r.v}</span>
          </div>
        ))}
      </div>
      {day.length >= 2 && coldest && warmest ? (
        <div className="pt-5">
          <span className="text-[15px] uppercase tracking-[.16em] text-ink-soft">Last 24 hours</span>
          <div className="pt-2">
            <HistoryLine points={day.map((h) => ({ t: hourTime(h), v: h.temp! }))} band={[5, 15]} from={now - 24 * 3_600_000} to={now} label={`Temperature over the last 24 hours, from ${deg(coldest.temp_min!, units)} to ${deg(warmest.temp_max!, units)}`} />
          </div>
          <div className="flex justify-between pt-2 text-[16px]">
            <span>
              Coldest <span className="font-mincho text-[20px]">{deg(coldest.temp_min!, units)}</span> <span className="text-ink-soft">at {clockWords(hourTime(coldest) - 30 * 60_000)}</span>
            </span>
            <span>
              Warmest <span className="font-mincho text-[20px]">{deg(warmest.temp_max!, units)}</span> <span className="text-ink-soft">at {clockWords(hourTime(warmest) - 30 * 60_000)}</span>
            </span>
          </div>
        </div>
      ) : null}
      {tips.length ? <Hitokoto className="mt-6">{tips.join(" ")}</Hitokoto> : null}
      <Link href="/sensors" className="tap inline-flex min-h-11 items-center pt-2 text-[16px] text-ink-soft underline underline-offset-4">
        Sensors ›
      </Link>
    </section>
  );
}

const NOTICE_OF = { 湿: "damp", 渇: "dry", 水: "water", 暑: "heat" } as const satisfies Record<string, NoticeKind>;

/** MC08b on Home: notices from the sensors' readings, in the same rows as the forecast's. */
export function SensorNotices() {
  const sensors = useSensors();
  const spaces = useSpaces();
  const now = useNow();
  const since = hourKey(new Date(now - 12 * 3_600_000));
  const hours = useSensorHours(since);
  if (!sensors?.length || !spaces || !hours) return null;
  const notices = sensorNotices(spaces, sensors, hours, now);
  if (!notices.length) return null;
  return (
    <div className="rise mx-8 mt-7 flex flex-col" style={{ "--i": 1 } as React.CSSProperties}>
      {notices.map((n) => (
        <NoticeRow key={`${n.kanji}${n.title}`} kind={NOTICE_OF[n.kanji]} title={n.title} detail={n.detail} href={n.href} />
      ))}
    </div>
  );
}
