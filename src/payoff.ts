/**
 * The debt payoff plan: when you are debt-free, in what order, and what it saves.
 *
 * Month by month: interest is added to every debt, each debt gets its normal payment, and everything left over goes to
 * one target debt. "Everything left over" is the extra you chose, plus the payments of debts already cleared (they keep
 * working instead of going back into spending), plus one-off boosts such as a bonus or a tax refund.
 *
 * Pure functions, no database, no dates taken from the clock: easy to test and to reuse.
 */
export interface PayoffDebt {
  id: string; name: string; balance: number;
  rate: number;      // yearly, decimal: 0.075 = 7.5%
  payment: number;   // what is paid on it each month today
}
export interface Boost { month: string; amount: number; label?: string }
export type Strategy = "avalanche" | "snowball";
export interface PayoffOptions { strategy: Strategy; extra: number; start: string; boosts?: Boost[]; maxMonths?: number }
export interface PayoffResult {
  debtFree: string | null;              // month of the last payment, or null when it never ends
  months: number | null;
  totalInterest: number;
  order: { id: string; name: string; month: string }[];
  stuck: string[];                      // debts still open when there is no end in sight
  timeline: { month: string; total: number }[];
}

const cents = (n: number) => Math.round(n * 100) / 100;
const next = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

function run(debts: PayoffDebt[], o: PayoffOptions, focused: boolean): PayoffResult {
  const max = o.maxMonths ?? 600;
  const open = debts.filter((d) => d.balance > 0.005).map((d) => ({ ...d, rate: Math.max(0, d.rate || 0), payment: Math.max(0, d.payment || 0) }));
  const boosts = focused ? (o.boosts ?? []) : [];
  // a boost dated before the start counts in the first month; later ones wait for their month
  const boostIn = (m: string, i: number) => boosts.filter((b) => b.amount > 0 && (b.month === m || (i === 0 && b.month < m))).reduce((s, b) => s + b.amount, 0);
  const lastBoost = boosts.reduce((m, b) => (b.month > m ? b.month : m), "");
  const extra = focused ? Math.max(0, o.extra || 0) : 0;
  const budget = open.reduce((s, d) => s + d.payment, 0) + extra;
  const total = () => cents(open.reduce((s, d) => s + d.balance, 0));

  const timeline = [{ month: o.start, total: total() }];
  const order: PayoffResult["order"] = [];
  let interest = 0;
  let debtFree: string | null = open.length ? null : o.start;
  let months: number | null = open.length ? null : 0;

  for (let i = 0; i < max && open.some((d) => d.balance > 0); i++) {
    const month = next(o.start, i);
    const before = total();
    for (const d of open) {
      if (d.balance <= 0) continue;
      const add = cents((d.balance * d.rate) / 12);
      d.balance = cents(d.balance + add);
      interest += add;
    }
    let pool = budget + boostIn(month, i);
    for (const d of open) {
      const pay = Math.min(d.payment, d.balance);
      d.balance = cents(d.balance - pay);
      pool -= pay;
    }
    if (focused) {
      const queue = open.filter((d) => d.balance > 0).sort((a, b) =>
        o.strategy === "snowball" ? a.balance - b.balance || b.rate - a.rate : b.rate - a.rate || a.balance - b.balance);
      for (const d of queue) {
        if (pool <= 0) break;
        const pay = Math.min(pool, d.balance);
        d.balance = cents(d.balance - pay);
        pool -= pay;
      }
    }
    for (const d of open) if (d.balance <= 0 && !order.some((x) => x.id === d.id)) order.push({ id: d.id, name: d.name, month });
    timeline.push({ month: next(o.start, i + 1), total: total() });
    if (!open.some((d) => d.balance > 0)) { debtFree = month; months = i + 1; break; }
    // the whole pile is not shrinking, and no boost is still to come: it never ends
    if (focused && total() >= before && month >= lastBoost) break;
  }
  return { debtFree, months, totalInterest: cents(interest), order, stuck: open.filter((d) => d.balance > 0).map((d) => d.name), timeline };
}

/** The plan, next to what happens if nothing changes (normal payments only, nothing rolled over). */
export function planPayoff(debts: PayoffDebt[], options: PayoffOptions) {
  const plan = run(debts, options, true);
  const baseline = run(debts, options, false);
  const comparable = plan.months !== null && baseline.months !== null;
  return {
    plan, baseline,
    interestSaved: comparable ? cents(baseline.totalInterest - plan.totalInterest) : null,
    monthsSaved: comparable ? baseline.months! - plan.months! : null,
  };
}
