/**
 * Cash-flow forecast and the "fixed this month" list.
 *
 * Both are built from history, not configuration: a charge that shows up on a similar day with a similar
 * amount in at least three of the last six months is treated as fixed. The forecast then replays those
 * forward day by day against each bank balance, adds the expected card bills and any planned one-offs,
 * and reports where the balance bottoms out.
 */
import type { Env } from "./env";
import { bounds, cycleKey, dateInCycle, daysBetween, shiftMonth, today as israelToday } from "./cycle";

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

interface Acct { id: string; name: string; type: string | null; balance: number | null; has_balance: number }

export interface Recur {
  key: string; accountId: string; accountName: string; accountType: string; description: string; category: string | null;
  amount: number; day: number; months: number; income: boolean; lastDate: string;
}

/** The current budget month and the ones before it, newest first. */
const monthsBack = (n: number): string[] => Array.from({ length: n }, (_, i) => shiftMonth(cycleKey(), -i));

/** Charges that repeat monthly: ≥3 of the last 6 months, a steady day of month, a steady amount. */
export async function findRecurring(env: Env): Promise<Recur[]> {
  const window = monthsBack(7);
  const rows = ((await env.DB.prepare(
    `SELECT t.id, t.account_id, t.date, t.month, t.description, t.amount, t.category, t.excluded, t.exclude_reason, a.name AS account_name, a.type AS account_type
     FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id
     WHERE t.month >= ?1 AND t.excluded = 0 AND ABS(t.amount) >= 25`
  ).bind(window[window.length - 1]).all()).results ?? []) as any[];

  const groups = new Map<string, any[]>();
  for (const r of rows) {
    const k = `${r.account_id}|${r.description}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: Recur[] = [];
  for (const [key, list] of groups) {
    const byMonth = new Map<string, any[]>();
    for (const r of list) byMonth.set(r.month, [...(byMonth.get(r.month) ?? []), r]);
    // one charge per month (a merchant visited five times a month is a habit, not a fixed payment)
    const monthly = [...byMonth.entries()].filter(([, v]) => v.length <= 2).map(([m, v]) => ({ m, r: v[0] }));
    if (monthly.length < 3) continue;
    const amounts = monthly.map(x => Math.abs(x.r.amount));
    const mean = avg(amounts);
    const spread = Math.sqrt(avg(amounts.map(a => (a - mean) ** 2))) / mean;
    if (spread > 0.15) continue; // fixed payments repeat their amount; habits (shops, restaurants) do not
    // the 30th and the 1st are neighbours, so measure days on a circle
    const raw = monthly.map(x => Number(x.r.date.slice(8, 10)));
    const days = Math.max(...raw) - Math.min(...raw) > 15 ? raw.map(d => (d <= 15 ? d + 30 : d)) : raw;
    if (Math.max(...days) - Math.min(...days) > 8) continue;
    const latest = monthly.sort((a, b) => b.m.localeCompare(a.m)).slice(0, 3).map(x => Math.abs(x.r.amount));
    const sample = monthly[0].r;
    const lastDate = monthly.map(x => x.r.date).sort().pop()!;
    if (daysBetween(lastDate, israelToday()) > 45) continue; // it stopped: a cancelled subscription is not a fixed cost
    out.push({
      key, accountId: sample.account_id, accountName: sample.account_name ?? sample.account_id, accountType: sample.account_type ?? "",
      description: sample.description, category: sample.category, amount: avg(latest), day: ((median(days) - 1) % 30) + 1, months: monthly.length,
      income: sample.amount > 0, lastDate,
    });
  }
  // the same payment seen on two accounts (a replaced card) is still one payment: keep the better-evidenced one
  const best = new Map<string, Recur>();
  for (const r of out) { const k = `${r.description}|${r.income}`; if (!best.has(k) || best.get(k)!.months < r.months) best.set(k, r); }
  return [...best.values()];
}

/** The next date a day-of-month falls on or after `from`. */
function nextOn(day: number, from: Date): Date {
  for (let i = 0; i < 3; i++) {
    const y = from.getUTCFullYear(), m = from.getUTCMonth() + i;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const d = new Date(Date.UTC(y, m, Math.min(day, last)));
    if (d >= from) return d;
  }
  return from;
}

export interface CashEvent { date: string; accountId: string; name: string; amount: number; kind: "income" | "fixed" | "card_bill" | "planned" }

export async function getCashflow(env: Env, horizonDays = 45) {
  const today = new Date(`${israelToday()}T00:00:00Z`);
  const end = new Date(today.getTime() + horizonDays * DAY);
  const accounts = ((await env.DB.prepare(`SELECT id, name, type, balance, has_balance FROM accounts`).all()).results ?? []) as unknown as Acct[];
  const banks = accounts.filter(a => a.type === "Bank" && a.has_balance === 1 && a.balance != null);
  const bankIds = new Set(banks.map(b => b.id));

  const events: CashEvent[] = [];
  const recurring = await findRecurring(env);
  for (const r of recurring.filter(x => bankIds.has(x.accountId))) {
    for (let d = nextOn(r.day, today); d <= end; d = nextOn(r.day, new Date(d.getTime() + 15 * DAY))) {
      // skip if this month's charge already posted (it is in the balance)
      if (daysBetween(r.lastDate, iso(d)) < 15) continue;
      events.push({ date: iso(d), accountId: r.accountId, name: r.description, amount: r.income ? r.amount : -r.amount, kind: r.income ? "income" : "fixed" });
    }
  }

  // card bills: the bank row paying a card, repeating at its usual size and day
  const billRows = ((await env.DB.prepare(
    `SELECT account_id, description, date, month, amount FROM transactions WHERE exclude_reason = 'card_bill' AND amount < 0 AND month >= ?1`
  ).bind(monthsBack(5)[4]).all()).results ?? []) as any[];
  const billGroups = new Map<string, any[]>();
  for (const b of billRows) billGroups.set(`${b.account_id}|${b.description}`, [...(billGroups.get(`${b.account_id}|${b.description}`) ?? []), b]);
  for (const list of billGroups.values()) {
    if (list.length < 2 || !bankIds.has(list[0].account_id)) continue;
    const recent = list.sort((a, b) => b.date.localeCompare(a.date));
    const amount = avg(recent.slice(0, 3).map(b => -b.amount));
    const day = median(list.map(b => Number(b.date.slice(8, 10))));
    for (let d = nextOn(day, today); d <= end; d = nextOn(day, new Date(d.getTime() + 15 * DAY))) {
      if (daysBetween(recent[0].date, iso(d)) < 15) continue;
      events.push({ date: iso(d), accountId: list[0].account_id, name: list[0].description, amount: -amount, kind: "card_bill" });
    }
  }

  // planned one-offs
  const planned = ((await env.DB.prepare(`SELECT name, amount, date FROM planned WHERE status = 'planned' AND date >= ?1`).bind(iso(today)).all()).results ?? []) as any[];
  for (const p of planned) if (p.date <= iso(end) && banks[0]) events.push({ date: p.date, accountId: banks[0].id, name: p.name, amount: -Math.abs(p.amount), kind: "planned" });

  events.sort((a, b) => a.date.localeCompare(b.date));

  // everyday drift: bank-direct spending that is not fixed (cash, transfers out, one-offs)
  const since = iso(new Date(today.getTime() - 90 * DAY));
  const fixedDesc = new Set(recurring.map(r => r.description));
  const direct = ((await env.DB.prepare(
    `SELECT description, amount FROM transactions WHERE excluded = 0 AND amount < 0 AND date >= ?1 AND account_id IN (${banks.map((_, i) => `?${i + 2}`).join(",") || "''"})`
  ).bind(since, ...banks.map(b => b.id)).all()).results ?? []) as any[];
  const dailyDrift = direct.filter(t => !fixedDesc.has(t.description)).reduce((s, t) => s + -t.amount, 0) / 90;

  // replay
  const perAccount = new Map(banks.map(b => [b.id, { id: b.id, name: b.name, start: b.balance as number, bal: b.balance as number, lowest: { date: iso(today), amount: b.balance as number } }]));
  const points: { date: string; balance: number }[] = [];
  let drift = 0;
  for (let d = new Date(today); d <= end; d = new Date(d.getTime() + DAY)) {
    const ds = iso(d);
    for (const e of events.filter(x => x.date === ds)) {
      const a = perAccount.get(e.accountId);
      if (a) a.bal += e.amount;
    }
    if (ds !== iso(today)) drift += dailyDrift;
    for (const a of perAccount.values()) if (a.bal < a.lowest.amount) a.lowest = { date: ds, amount: a.bal };
    points.push({ date: ds, balance: [...perAccount.values()].reduce((s, a) => s + a.bal, 0) - drift });
  }
  const lowest = points.reduce((m, p) => (p.balance < m.balance ? p : m), points[0] ?? { date: iso(today), balance: 0 });
  const firstNegative = points.find(p => p.balance < 0) ?? null;
  const eom = bounds(cycleKey()).end;
  return {
    asOf: iso(today), horizonEnd: iso(end), startBalance: banks.reduce((s, b) => s + (b.balance as number), 0),
    dailyDrift, points, events, lowest, firstNegative,
    endOfMonth: points.find(p => p.date === eom)?.balance ?? null,
    accounts: [...perAccount.values()].map(a => ({ id: a.id, name: a.name, start: a.start, end: a.bal, lowest: a.lowest })),
  };
}

export async function getFixed(env: Env, month: string) {
  const found = await findRecurring(env);
  const recurring = found.filter(r => !r.income);
  const incomes = found.filter(r => r.income);
  const posted = ((await env.DB.prepare(`SELECT account_id, description, date, amount FROM transactions WHERE month = ?1 AND excluded = 0`).bind(month).all()).results ?? []) as any[];
  const seen = new Map(posted.map(p => [`${p.account_id}|${p.description}`, p]));
  const today = israelToday();
  const map = (r: Recur) => {
    const hit = seen.get(r.key);
    const date = dateInCycle(month, r.day);
    return {
      description: r.description, account: r.accountName, category: r.category, expected: r.amount, day: Math.round(r.day), months: r.months,
      paid: !!hit, paidAmount: hit ? Math.abs(hit.amount) : null, paidDate: hit ? String(hit.date).slice(0, 10) : null,
      dueDate: date, overdue: !hit && date < today,
    };
  };
  const items = recurring.map(map).sort((a, b) => a.day - b.day);
  const inc = incomes.map(map).sort((a, b) => a.day - b.day);
  return {
    month, items, income: inc,
    totals: {
      expected: items.reduce((s, i) => s + i.expected, 0),
      paid: items.filter(i => i.paid).reduce((s, i) => s + (i.paidAmount ?? 0), 0),
      remaining: items.filter(i => !i.paid).reduce((s, i) => s + i.expected, 0),
      incomeExpected: inc.reduce((s, i) => s + i.expected, 0), incomeReceived: inc.filter(i => i.paid).reduce((s, i) => s + (i.paidAmount ?? 0), 0),
    },
  };
}
