import { app } from './household';

const ils = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 });
const ils2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'ILS', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const locale = () => (app.language === 'he' ? 'he-IL' : 'en-US');
/** Keeps "-₪1,234" in one piece inside a Hebrew sentence. */
const keep = (s: string) => (app.language === 'he' ? `\u2066${s}\u2069` : s);

export const money = (n: number | null | undefined, cents = false) => (n == null ? '—' : keep((cents ? ils2 : ils).format(cents ? n : Math.round(n) || 0)));
/** With a plus for a month that ended ahead. */
export const signed = (n: number) => (Math.round(n) > 0 ? keep(`+${ils.format(Math.round(n))}`) : money(n));
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n)}%`);

const at = (d: string) => new Date(`${d.length === 7 ? `${d}-01` : d.slice(0, 10)}T12:00:00Z`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...o, timeZone: 'UTC' }).format(at(d));
export const day = (d: string | null | undefined) => (d ? fmt(d, { day: 'numeric', month: 'short' }) : '—');
export const dayYear = (d: string | null | undefined) => (d ? fmt(d, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
/** An ordinary calendar month, such as the debt-free month. */
export const calendarMonth = (key: string) => fmt(key, { month: 'long', year: 'numeric' });

/** A budget month: "December 2026", or "10 Dec – 9 Jan 2027" when months start on the 10th. */
export function monthName(key: string): string {
  const s = app.monthStartDay;
  if (s === 1) return calendarMonth(key);
  const next = shiftMonth(key, 1);
  return `${s} ${fmt(key, { month: 'short' })} – ${s - 1} ${fmt(next, { month: 'short' })} ${next.slice(0, 4)}`;
}
export const shortMonth = (key: string) => (app.monthStartDay === 1 ? '' : `${app.monthStartDay} `) + fmt(key, { month: 'short' });

export function currentMonth(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return Number(today.slice(8, 10)) >= app.monthStartDay ? today.slice(0, 7) : shiftMonth(today.slice(0, 7), -1);
}
export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}
