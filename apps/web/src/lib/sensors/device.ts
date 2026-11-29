/**
 * This phone's id, so a sensor's row says which phone reads it (the one with
 * its connection). Kept in this browser only; never sent anywhere but the
 * family's shared field (as the sensor's `reader`).
 */
const KEY = "uchibatake-device";

export function deviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    // Storage blocked: an id for this visit (the sensor is read while the app stays open).
    return (globalThis as { __uchiDevice?: string }).__uchiDevice ??= crypto.randomUUID();
  }
}
