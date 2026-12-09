"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseButton, Progress } from "@/components/ui/bars";
import { Button, ButtonLink } from "@/components/ui/button";
import { ChoiceList } from "@/components/ui/choice";
import { InkDropLoader } from "@/components/ui/enso";
import { Field } from "@/components/ui/field";
import { Hitokoto } from "@/components/ui/notes";
import { PageLoader } from "@/components/ui/page-loader";
import { Seal } from "@/components/ui/seal";
import { Stepper } from "@/components/ui/stepper";
import { getMeta, setMeta } from "@/lib/data/db";
import { useSettings, useSpaces } from "@/lib/data/hooks";
import { useData } from "@/lib/data/provider";
import { addSensor } from "@/lib/data/repo";
import type { SensorKind, SensorValue, SensorVia, Space } from "@uchibatake/core/types";
import { deg, toUnits } from "@uchibatake/core/forecast";
import { useForecastState } from "@/lib/forecast-context";
import { bluetoothHere, findSensor, watchSensor, type AirSample, type BtDevice } from "@/lib/sensors/bluetooth";
import { deviceId } from "@/lib/sensors/device";
import { candidates, guessEntities, nameOf, normaliseUrl, valueOf, VALUES_FOR, type Hub, type HubProblem, type HubState } from "@uchibatake/core/hub";
import { blockedByHttps, checkHub, getHub, HubError, hubStates, setHub } from "@/lib/sensors/hub";
import { BT_KEY, rememberDevice } from "@/lib/sensors/live";
import { recordSample, type Sample } from "@/lib/sensors/record";
import { KIND_WORDS } from "@uchibatake/core/sensor-words";
import { isIndoors } from "@uchibatake/core/space-words";
import { ReadingSheet } from "@/components/grow/shelter-block";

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
