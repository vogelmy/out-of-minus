/**
 * The budget month. It can start on any day from 1 to 28 (Settings), so it can follow payday or the card billing date.
 * The key "2026-12" means the month that STARTS in December: 1-31 Dec when the start day is 1, or 10 Dec - 9 Jan
 * when it is 10. Every date in the app is a plain Israel calendar day, "YYYY-MM-DD".
 */
let START = 1;
export const setStartDay = (d: unknown) => {
  const n = Math.floor(Number(d));
  START = n >= 1 && n <= 28 ? n : 1;
};
export const getStartDay = () => START;

const DAY = 86_400_000;
const israel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The Israel calendar day of an instant. A plain "YYYY-MM-DD" is returned as it is. */
export function dayOf(d: Date | string = new Date()): string {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return israel.format(typeof d === "string" ? new Date(d) : d);
}
export const today = () => dayOf(new Date());
export const addDays = (day: string, n: number) => fromUtc(utc(day) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function cycleKey(d: Date | string = new Date()): string {
  const day = dayOf(d);
  const key = day.slice(0, 7);
  return Number(day.slice(8, 10)) >= START ? key : shiftMonth(key, -1);
}

/** First day, last day and length of a budget month. */
export function bounds(key: string): { start: string; end: string; days: number } {
  const dd = String(START).padStart(2, "0");
  const start = `${key}-${dd}`;
  const next = `${shiftMonth(key, 1)}-${dd}`;
  return { start, end: addDays(next, -1), days: daysBetween(start, next) };
}

/** How far through a budget month we are. Past months count as finished, future ones as not started. */
export function pace(key: string, now = today()) {
  const { start, end, days } = bounds(key);
  const n = now > end ? days : now < start ? 0 : daysBetween(start, now) + 1;
  return { dayOfMonth: n, daysInMonth: days, fraction: n / days, daysLeft: Math.max(1, days - n + 1), start, end };
}

/** The date inside a budget month that falls on a given day of the calendar month (31 becomes the last day). */
export function dateInCycle(key: string, dayOfMonth: number): string {
  const cal = dayOfMonth >= START ? key : shiftMonth(key, 1);
  const [y, m] = cal.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${cal}-${String(Math.min(Math.max(1, Math.round(dayOfMonth)), last)).padStart(2, "0")}`;
}

/** Refiles every transaction after the start day changes. */
export const monthColumnSql = (start = START) =>
  start === 1
    ? `UPDATE transactions SET month = substr(date,1,7)`
    : `UPDATE transactions SET month = CASE WHEN CAST(substr(date,9,2) AS INTEGER) >= ${start}
         THEN substr(date,1,7) ELSE strftime('%Y-%m', date(substr(date,1,7) || '-01', '-1 month')) END`;
