/**
 * What is owed, from two places: the debts you typed in, and the live balances. A bank account below zero is an
 * overdraft and joins the list by itself; a debt can also follow a synced account (a US credit card, for example).
 */
import { cycleKey, shiftMonth, dayOf } from "./cycle";
import { planPayoff, type PayoffDebt, type Strategy } from "./payoff";
import { ASSUMED_OVERDRAFT_RATE, type Settings } from "./settings";

export interface DebtRow {
  id: string; lender: string | null; name: string; kind: string; balance: number; monthly_payment: number;
  payments_left: number | null; rate: number | null; note: string | null; account_id: string | null;
  /** true for an overdraft read from the bank balance: nothing to edit except the rate in Settings */
  live: boolean; rateAssumed: boolean;
}

export async function getDebts(db: D1Database, s: Settings): Promise<DebtRow[]> {
  const [d, a] = await Promise.all([
    db.prepare(`SELECT * FROM debts ORDER BY sort_order, balance DESC`).all(),
    db.prepare(`SELECT id, name, institution, type, balance FROM accounts WHERE has_balance = 1`).all(),
  ]);
  const accounts = (a.results ?? []) as any[];
  const byId = new Map(accounts.map((x) => [x.id, x]));
  const rows: DebtRow[] = ((d.results ?? []) as any[]).map((r) => {
    const linked = r.account_id ? byId.get(r.account_id) : null;
    return {
      id: r.id, lender: r.lender, name: r.name ?? r.id, kind: r.kind ?? "loan",
      balance: linked ? Math.max(0, -(linked.balance ?? 0)) : (r.balance ?? 0),
      monthly_payment: r.monthly_payment ?? 0, payments_left: r.payments_left ?? null, rate: r.rate ?? null, note: r.note ?? null,
      account_id: r.account_id ?? null, live: false, rateAssumed: false,
    };
  });
  const linkedIds = new Set(rows.map((r) => r.account_id).filter(Boolean));
  for (const x of accounts) {
    if (x.type !== "Bank" || !(x.balance < 0) || linkedIds.has(x.id)) continue;
    rows.unshift({
      id: `overdraft:${x.id}`, lender: x.institution, name: `${s.language === "he" ? "מינוס" : "Overdraft"}: ${x.name}`, kind: "overdraft", balance: -x.balance, monthly_payment: 0,
      payments_left: null, rate: s.overdraftRate ?? ASSUMED_OVERDRAFT_RATE, note: null, account_id: x.id, live: true, rateAssumed: s.overdraftRate === null,
    });
  }
  return rows;
}

/** Money in the bank and money owed, without counting an overdraft twice (it is already a negative bank balance). */
export async function getPosition(db: D1Database, s: Settings) {
  const bank = ((await db.prepare(`SELECT id, balance FROM accounts WHERE type = 'Bank' AND has_balance = 1`).all()).results ?? []) as any[];
  const bankIds = new Set(bank.map((b) => b.id));
  const debts = await getDebts(db, s);
  const bankTotal = bank.reduce((t, b) => t + (b.balance ?? 0), 0);
  const outside = debts.filter((d) => !(d.account_id && bankIds.has(d.account_id)));
  const debtTotal = outside.reduce((t, d) => t + d.balance, 0);
  return {
    debts, bank: bankTotal, debt: debtTotal, net: bankTotal - debtTotal,
    overdraft: bank.reduce((t, b) => t + Math.max(0, -(b.balance ?? 0)), 0),
    debtMonthly: debts.reduce((t, d) => t + d.monthly_payment, 0),
  };
}

/** What usually comes in and goes out: the average of the last (up to) three finished budget months that have data. */
export async function getMonthlyResult(db: D1Database) {
  const now = cycleKey();
  const rows = ((await db.prepare(
    `SELECT month, SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS income, SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END) AS spent
     FROM transactions WHERE excluded = 0 AND month < ?1 AND month >= ?2 GROUP BY month ORDER BY month DESC LIMIT 3`
  ).bind(now, shiftMonth(now, -6)).all()).results ?? []) as any[];
  if (!rows.length) return null;
  const avg = (k: string) => rows.reduce((t, r) => t + r[k], 0) / rows.length;
  return { income: avg("income"), spent: avg("spent"), result: avg("income") - avg("spent"), months: rows.length };
}

export async function getPayoff(db: D1Database, s: Settings, over: { extra?: number; strategy?: Strategy } = {}) {
  const [debts, usual] = await Promise.all([getDebts(db, s), getMonthlyResult(db)]);
  const extra = over.extra ?? s.plan.extra;
  const strategy = over.strategy ?? s.plan.strategy;
  const included = debts.filter((d) => d.balance > 0 && (s.plan.includeMortgage || d.kind !== "mortgage"));
  const input: PayoffDebt[] = included.map((d) => ({ id: d.id, name: d.name, balance: d.balance, rate: d.rate ?? 0, payment: d.monthly_payment }));
  const start = dayOf().slice(0, 7);
  const result = planPayoff(input, { strategy, extra, start, boosts: s.plan.boosts });
  const other = planPayoff(input, { strategy: strategy === "avalanche" ? "snowball" : "avalanche", extra, start, boosts: s.plan.boosts });

  // The date is only as good as the money behind it, so say when it is not there yet.
  const warnings: { code: string; amount?: number; names?: string[] }[] = [];
  if (usual && usual.result < 0) warnings.push({ code: "losing", amount: -usual.result });
  else if (usual && extra > usual.result) warnings.push({ code: "extra_too_big", amount: usual.result });
  const noRate = included.filter((d) => d.rate === null).map((d) => d.name);
  if (noRate.length) warnings.push({ code: "no_rate", names: noRate });
  if (included.some((d) => d.rateAssumed)) warnings.push({ code: "assumed_overdraft_rate", amount: ASSUMED_OVERDRAFT_RATE * 100 });

  return {
    debts, total: included.reduce((t, d) => t + d.balance, 0), extra, strategy, settings: s.plan, usual, warnings, ...result,
    otherStrategy: { debtFree: other.plan.debtFree, totalInterest: other.plan.totalInterest },
  };
}
