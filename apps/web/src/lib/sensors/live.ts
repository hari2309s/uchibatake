import type { BtDevice } from "./bluetooth";

/*
 * Bluetooth sensors this page can reach right now: found in setup (SN03), or
 * found again by "Reconnect" (SN07). The browser forgets them on reload unless
 * it can list devices it was allowed before.
 */
const devices = new Map<string, BtDevice>();
const listeners = new Set<() => void>();

export const BT_KEY = "bluetooth"; // meta: sensor id → the browser's device id (this phone only)

export function rememberDevice(device: BtDevice) {
  devices.set(device.id, device);
  listeners.forEach((l) => l());
}
export const deviceFor = (id: string) => devices.get(id);
export function onDevices(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
