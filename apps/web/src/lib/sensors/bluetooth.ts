/*
 * Bluetooth nearby (SN02): a sensor that offers the standard Environmental
 * Sensing service (0x181A), read by this phone while the app is open near it.
 * Web Bluetooth is in Chrome on Android and computers; not on iPhone yet.
 * Temperature (0x2A6E): sint16, 0.01 °C. Humidity (0x2A6F): uint16, 0.01 %.
 * Battery (0x180F / 0x2A19): uint8, %.
 */

const ESS = 0x181a;
const TEMP = 0x2a6e;
const HUMIDITY = 0x2a6f;
const BATTERY_SERVICE = 0x180f;
const BATTERY = 0x2a19;

/* The few Web Bluetooth types we use (not in TypeScript's DOM library). */
interface Char extends EventTarget {
  value?: DataView;
  properties: { notify: boolean };
  readValue(): Promise<DataView>;
  startNotifications(): Promise<Char>;
}
interface Service {
  getCharacteristic(uuid: number): Promise<Char>;
}
interface Server {
  connected: boolean;
  getPrimaryService(uuid: number): Promise<Service>;
  disconnect(): void;
}
export interface BtDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: { connect(): Promise<Server>; connected: boolean; disconnect(): void };
}
interface Bluetooth {
  requestDevice(o: { filters: { services: number[] }[]; optionalServices?: number[] }): Promise<BtDevice>;
  getDevices?: () => Promise<BtDevice[]>;
}
const bt = () => (typeof navigator !== "undefined" ? (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth : undefined);

/** Can this browser use Bluetooth sensors at all? */
export const bluetoothHere = () => !!bt();

export interface AirSample {
  temp: number | null;
  humidity: number | null;
  battery: number | null;
}

/** Asks the phone to find a sensor nearby (must follow a tap). Null if the family cancelled. */
export async function findSensor(): Promise<BtDevice | null> {
  try {
    return await bt()!.requestDevice({ filters: [{ services: [ESS] }], optionalServices: [BATTERY_SERVICE] });
  } catch (e) {
    if ((e as Error).name === "NotFoundError") return null; // "Cancel" in the phone's chooser, or nothing found
    throw e;
  }
}

/** Sensors this browser already has permission for (after a reload), where the browser can say. */
export async function knownSensor(id: string): Promise<BtDevice | null> {
  const list = await bt()?.getDevices?.().catch(() => []);
  return list?.find((d) => d.id === id) ?? null;
}

const temp = (v: DataView) => (v.byteLength >= 2 ? v.getInt16(0, true) / 100 : null);
const humidity = (v: DataView) => (v.byteLength >= 2 ? v.getUint16(0, true) / 100 : null);

/**
 * Connects and reads once, then calls `onSample` whenever the sensor sends a
 * new value (or every few minutes if it can't send). Returns a stop function.
 */
export async function watchSensor(device: BtDevice, onSample: (s: AirSample) => void): Promise<() => void> {
  const server = await device.gatt!.connect();
  const ess = await server.getPrimaryService(ESS);
  const t = await ess.getCharacteristic(TEMP).catch(() => null);
  const h = await ess.getCharacteristic(HUMIDITY).catch(() => null);
  const b = await server
    .getPrimaryService(BATTERY_SERVICE)
    .then((s) => s.getCharacteristic(BATTERY))
    .catch(() => null);
  const last: AirSample = { temp: null, humidity: null, battery: null };
  const read = async () => {
    if (t) last.temp = temp(await t.readValue());
    if (h) last.humidity = humidity(await h.readValue());
    if (b) last.battery = (await b.readValue()).getUint8(0);
  };
  await read();
  if (last.temp === null && last.humidity === null) {
    server.disconnect();
    throw new Error("no readings");
  }
  onSample({ ...last });
  const stops: (() => void)[] = [];
  for (const [c, set] of [
    [t, (v: DataView) => (last.temp = temp(v))],
    [h, (v: DataView) => (last.humidity = humidity(v))],
  ] as const) {
    if (!c?.properties.notify) continue;
    const on = () => {
      if (c.value) set(c.value);
      onSample({ ...last });
    };
    c.addEventListener("characteristicvaluechanged", on);
    await c.startNotifications().catch(() => undefined);
    stops.push(() => c.removeEventListener("characteristicvaluechanged", on));
  }
  // Read again every few minutes too (sensors that can't send, and the battery).
  const every = setInterval(() => {
    if (!server.connected) return;
    void read().then(() => onSample({ ...last }), () => undefined);
  }, 5 * 60_000);
  return () => {
    clearInterval(every);
    stops.forEach((s) => s());
    if (server.connected) server.disconnect();
  };
}
