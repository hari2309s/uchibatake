import { getMeta, setMeta, type FieldDB } from "./data/db";
import { getSettings, live, noticeOn } from "./data/repo";
import { addDays, isoDate } from "@uchibatake/core/dates";
import { clockMinutes as minutes, frostWarningBody, isQuiet, jobsLine, openThisWeek, openToday, weekLine } from "@uchibatake/core/notes";
import { FORECAST_KEY, NOTES_SENT_KEY } from "@/sw/shared";
import type { Forecast } from "@uchibatake/core/forecast";
import { roughArea } from "@uchibatake/core/place";
import { calledOffWords, freshNotice, lowAfter, noticeReminder, noticeStands, taskStands } from "@uchibatake/core/weather";

export { isQuiet };

/*
 * Gentle notes (M05): one a day (or once a week) at the hour the family chose, and a warning
 * when there's frost tonight. Never during quiet hours, never more than that,
 * and only after they've allowed notes. Without a push server (that comes
 * with sync), notes are sent while Uchibatake is open or running on the phone.
 */

export const notesAllowed = () => typeof Notification !== "undefined" && Notification.permission === "granted";

async function show(title: string, body: string, tag: string, url: string) {
  const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) await reg.showNotification(title, { body, tag, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url } });
  else new Notification(title, { body, tag, icon: "/icons/icon-192.png" });
}

/** The forecast kept on the phone, if it's for the family's own area (after a move, an old one isn't). */
async function forecastHere(db: FieldDB): Promise<Forecast | undefined> {
  const [f, households] = await Promise.all([getMeta<Forecast>(db, FORECAST_KEY), live(db.households)]);
  const area = households[0]?.area;
  if (!f || !area) return undefined;
  const r = roughArea(area.lat, area.lon);
  return f.lat === r.lat && f.lon === r.lon ? f : undefined;
}

/** Sends today's note and a frost warning if they're due and not sent yet. */
export async function sendDueNotes(db: FieldDB, now = new Date()): Promise<void> {
  if (!notesAllowed()) return;
  // One check at a time across tabs, so a note is never sent twice.
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks) return void (await locks.request("uchibatake-notes", { ifAvailable: true }, async (lock) => (lock ? check(db, now) : undefined)));
  return check(db, now);
}

let running = false;
async function check(db: FieldDB, now: Date): Promise<void> {
  if (running) return;
  running = true;
  try {
    await checkInner(db, now);
  } finally {
    running = false;
  }
}

async function checkInner(db: FieldDB, now: Date): Promise<void> {
  const settings = await getSettings(db);
  if (isQuiet(now, settings.quietHours)) return;
  const today = isoDate(now);
  const sent = (await getMeta<Record<string, string>>(db, NOTES_SENT_KEY)) ?? {};
  const forecast = await forecastHere(db);

  if (settings.dailyRound && sent.daily !== today && now.getHours() * 60 + now.getMinutes() >= minutes(settings.dailyRound)) {
    // Once a week instead, when chosen: only on that day, about the week ahead.
    const weekly = settings.noteWeekday !== null;
    if (!weekly || now.getDay() === settings.noteWeekday) {
      // Open jobs due by today (or by the week's end), by index: done ones never count here; nor, as on Home,
      // a night's job the newest forecast has called off (core/night taskStands).
      const tasks = (await db.tasks.where("open_due").belowOrEqual(weekly ? addDays(today, 6) : today).toArray()).filter((t) => taskStands(t, forecast));
      const line = weekly ? weekLine(openThisWeek(tasks, today)) : jobsLine(openToday(tasks, today));
      if (line) await show(weekly ? "This week in the field" : "Today in the field", line, "daily", weekly ? "/week" : "/");
    }
    sent.daily = today;
  }

  if (settings.frostWarnings) {
    const kept = await noticeOn(db, today, "frost");
    if (kept && sent.frost !== today) {
      // Not if the newest forecast has called the frost off (it may come back, and then so does the warning);
      // with the newest forecast's low (a frost that deepened since the notice was made says so).
      const frost = noticeStands(kept, forecast) ? freshNotice(kept, forecast) : undefined;
      // The warning goes out when it's useful: about an hour before sunset (the notice's time), or from 15:00.
      const due = frost ? minutes(frost.remind_at ?? "15:00") <= now.getHours() * 60 + now.getMinutes() : false;
      if (frost && due) {
        await show("Frost tonight", frostWarningBody(frost, settings.units), "frost", `/notice/${frost.id}`);
        sent.frost = today;
      }
    } else if (kept && sent.frost === today && sent.frostOff !== today) {
      // The warning went out, and since then the forecast has called the frost off: say so once, calmly, so
      // nobody is out with fleece for nothing (never in quiet hours: checked above). Same tag: it replaces it.
      const off = calledOffWords(kept, forecast, settings.units);
      if (off) {
        await show(off.title, off.body, "frost", `/notice/${kept.id}`);
        sent.frostOff = today;
      }
    } else if (kept && sent.frostOff === today && sent.frostBack !== today && lowAfter(kept.for_date, forecast) !== null && noticeStands(kept, forecast)) {
      // Only on a forecast that says so (no forecast here, after a move, can't say: no "after all" from that).
      // Called off, then back: warned once more, and that's the last (a forecast going back and forth all
      // evening never sends more than these three).
      await show("Frost tonight after all", frostWarningBody(freshNotice(kept, forecast), settings.units), "frost", `/notice/${kept.id}`);
      sent.frostBack = today;
    }
  }
  // Reminders with a time: a note at (or a little after) that time, once that day, if not done yet. One made
  // from a notice follows it: not once the forecast has called it off or everything's done, and it counts
  // what's left now (core/weather noticeReminder).
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const notices = await db.notices.where("for_date").equals(today).toArray();
  for (const r of await live(db.reminders)) {
    const dueToday = r.on === today || (r.repeat === "daily" && r.on <= today);
    const doneToday = !!r.done_at && isoDate(new Date(r.done_at)) === today;
    if (!r.time || !dueToday || doneToday || sent[`rem:${r.id}`] === today || minutes(r.time) > nowMin) continue;
    const from = noticeReminder(r, notices, forecast);
    if (from && !from.stands) continue;
    await show(from?.title ?? r.title, "A reminder from your field.", `rem:${r.id}`, "/reminders");
    sent[`rem:${r.id}`] = today;
  }
  // Only today's reminder marks are kept.
  for (const k of Object.keys(sent)) if (k.startsWith("rem:") && sent[k] !== today) delete sent[k];
  await setMeta(db, NOTES_SENT_KEY, sent);
}
