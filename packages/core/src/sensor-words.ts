import type { Sensor, SensorHour, SensorKind, Space } from "./types.ts";
import { isIndoors } from "./space-words.ts";
import { formatDay } from "./dates.ts";

/*
 * The words for sensors (SN07, MC07b, MC08b). Every state is written in
 * words, never as a red icon. Thresholds, and where they come from:
 *  - humidity: most leaves are happy between 40 and 70% (the app's ひとこと);
 *    grey mould (botrytis) spreads in still, damp air above about 85% (RHS:
 *    grey mould; ventilate to lower the humidity).
 *  - heat: 30° and above, as the forecast's heat notice.
 *  - water pH: 5.5–6.5, the range hydroponic growers aim for with leafy greens
 *    and herbs (as the rack panel).
 *  - soil: probes differ, so the words are rough bands of their own percent.
 */

export const QUIET_MS = 2 * 60 * 60_000;
export const LOW_BATTERY = 20;

export type SensorState = "fine" | "battery" | "quiet" | "removed";

export const KIND_WORDS: Record<SensorKind, { name: string; line: string }> = {
  air: { name: "Temperature & humidity", line: "How warm it is, and how damp the air feels." },
  soil: { name: "Soil moisture", line: "Whether the roots are dry, moist or wet." },
  light: { name: "Light", line: "How many bright hours the spot really gets." },
  tank: { name: "Tank: level, pH, feed", line: "For water-grown racks. pH is how sour the water is. EC is how strong the feed is." },
};

/** The newest hour of each sensor. */
export function latestHours(hours: SensorHour[]): Map<string, SensorHour> {
  const out = new Map<string, SensorHour>();
  for (const h of hours) {
    if (h.deleted_at) continue;
    const p = out.get(h.sensor_id);
    if (!p || h.last_at > p.last_at) out.set(h.sensor_id, h);
  }
  return out;
}

export function stateOf(sensor: Sensor, last: SensorHour | undefined, now: number): SensorState {
  if (sensor.removed_on) return "removed";
  if (!last || now - last.last_at > QUIET_MS) return "quiet";
  if (last.battery !== null && last.battery < LOW_BATTERY) return "battery";
  return "fine";
}

/** "4 min ago", "2 h ago", "since 6 am". */
export function agoWords(at: number, now: number): string {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export function clockWords(at: number): string {
  const d = new Date(at);
  const h = d.getHours();
  const m = d.getMinutes();
  const hh = h % 12 || 12;
  return `${hh}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "Greenhouse · by the tomatoes". */
export function sensorName(sensor: Sensor, space: Space | undefined): string {
  const where = space?.name ?? "A space";
  return sensor.spot ? `${where} · ${sensor.spot}` : sensor.kind === "air" ? where : `${where} ${sensor.kind === "tank" ? "· tank" : sensor.kind}`;
}

export const tempWord = (c: number) => (c < 0 ? "freezing" : c < 5 ? "cold" : c < 16 ? "snug" : c < 30 ? "warm" : "hot");
export const humidityWord = (p: number, sheltered: boolean) => (p >= 85 ? (sheltered ? "damp, air it at midday" : "damp") : p < 40 ? "dry air" : "comfortable");
export const soilWord = (p: number) => (p < 20 ? "Dry" : p < 60 ? "Moist" : "Wet");
export const phWord = (ph: number) => (ph < 5.5 ? "a little sour" : ph > 6.5 ? "not sour enough" : "just right");

/** Bright light, by the app's own measure: an hour with readings of 1,000 lux or more. */
export const BRIGHT_LUX = 1000;
export function brightHours(hours: SensorHour[], sensorId: string, day: string): number {
  return hours.filter((h) => h.sensor_id === sensorId && !h.deleted_at && h.hour.startsWith(day) && (h.lux ?? 0) >= BRIGHT_LUX).length;
}

/** The state line on a device card (SN07). */
export function stateWords(sensor: Sensor, last: SensorHour | undefined, now: number): string {
  const state = stateOf(sensor, last, now);
  if (state === "removed") return `Removed ${formatDay(sensor.removed_on ?? "", { day: "numeric", month: "short" })}. Its readings stay in your journal.`;
  if (state === "quiet") return last ? `Quiet. No reading since ${clockWords(last.last_at)}. It may be out of range. The app goes on with the forecast.` : "No reading yet. The app goes on with the forecast.";
  const battery = last!.battery === null ? null : last!.battery < LOW_BATTERY ? "Battery low. Change it this week." : "battery good";
  const ago = agoWords(last!.last_at, now);
  return state === "battery" ? `${battery} Read ${ago}.` : ["Fine", agoWords(last!.last_at, now), battery].filter(Boolean).join(" · ");
}

export interface SensorNotice {
  kanji: "湿" | "渇" | "水" | "暑";
  title: string;
  detail: string;
  href: string;
}

const sheltered = (s: Space) => s.type === "greenhouse" || !!s.shelter?.protections.length;

/** MC08b: notices from the sensors' recent hours (only from sensors that aren't quiet). */
export function sensorNotices(spaces: Space[], sensors: Sensor[], hours: SensorHour[], now: number): SensorNotice[] {
  const out: SensorNotice[] = [];
  const latest = latestHours(hours);
  for (const sensor of sensors) {
    const space = spaces.find((s) => s.id === sensor.space_id);
    const last = latest.get(sensor.id);
    if (!space || !last || stateOf(sensor, last, now) === "quiet" || sensor.removed_on) continue;
    const name = space.name.toLowerCase();
    const href = `/spaces/${space.id}`;
    const mine = hours.filter((h) => h.sensor_id === sensor.id && !h.deleted_at).sort((a, b) => b.hour.localeCompare(a.hour));
    if (sensor.kind === "air") {
      if (last.temp_max !== null && last.temp_max >= 30 && !isIndoors(space)) {
        const what = space.type === "greenhouse" ? "Open the vents and the door, and water at the start of the day." : space.shelter?.protections.includes("cold-frame") ? "Open the lid wide, and water at the start of the day." : "Move the pots into shade if you can, and water at dawn.";
        out.push({ kanji: "暑", title: `The ${name} reached ${Math.round(last.temp_max)}°`, detail: what, href });
      }
      // Damp for three hours or more in a row, up to now.
      let run = 0;
      for (const h of mine) {
        if (h.humidity === null || h.humidity < 85) break;
        run++;
      }
      if (run >= 3 && sheltered(space)) {
        const since = mine[run - 1];
        const open = space.type === "greenhouse" ? "Open the door for an hour at midday" : "Prop the lid open for an hour at midday";
        out.push({ kanji: "湿", title: `Damp air in the ${name}`, detail: `${Math.round(last.humidity!)}% since ${clockWords(new Date(`${since.hour}:00:00`).getTime())}. ${open} so grey mould can't settle.`, href });
      }
    }
    if (sensor.kind === "soil" && last.soil !== null && last.soil < 20) out.push({ kanji: "渇", title: `The ${name} soil is drying`, detail: `${Math.round(last.soil)}%. Water it today, at the roots.`, href });
    if (sensor.kind === "tank") {
      if (last.level !== null && last.level < 25) out.push({ kanji: "渇", title: `The ${name} tank is low`, detail: `${Math.round(last.level)}% left. Top it up today.`, href });
      if (last.ph !== null && (last.ph < 5.5 || last.ph > 6.5)) out.push({ kanji: "水", title: `The ${name} water is ${phWord(last.ph)}`, detail: `pH ${last.ph.toFixed(1)}. Change half the tank this weekend. pH: how sour the water is.`, href });
    }
  }
  return out;
}
