/** Local calendar dates as "YYYY-MM-DD" (never UTC: "today" is the family's today). */
export function isoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A local date from "YYYY-MM-DD" (midday, so DST shifts never move the day). */
export function parseIsoDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Whole days from one "YYYY-MM-DD" to another (negative when b is earlier). */
export const daysBetween = (a: string, b: string) => Math.round((parseIsoDate(b).getTime() - parseIsoDate(a).getTime()) / 86_400_000);

export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/** A "YYYY-MM-DD" day written out in British English ("Tuesday", "23 November"), as the family's own calendar day. */
export function formatDay(iso: string, options: Intl.DateTimeFormatOptions): string {
  return parseIsoDate(iso).toLocaleDateString("en-GB", options);
}
