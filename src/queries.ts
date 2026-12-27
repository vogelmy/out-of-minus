/** The numbers behind the Home, Budget, Income and Simple screens. */
import { cycleKey, pace, shiftMonth } from "./cycle";
import { getPosition } from "./debts";
import { getFixed } from "./forecast";
import type { Env } from "./env";
import type { Settings } from "./settings";

export async function getOverview(env: Env, month: string, settings: Settings) {
  const db = env.DB;
  const [accounts, budgets, spendRows, totals, sync, recent, snaps, position] = await Promise.all([
    db.prepare(`SELECT id, name, institution, type, balance, has_balance, updated_at FROM accounts ORDER BY type, name`).all(),
    db.prepare(`SELECT category, monthly_limit FROM budgets ORDER BY sort_order, category`).all(),
    db.prepare(`SELECT category, SUM(-amount) AS spent, COUNT(*) AS n FROM transactions
                WHERE month = ?1 AND excluded = 0 AND amount < 0 GROUP BY category ORDER BY spent DESC`).bind(month).all(),
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN amount < 0 THEN -amount END), 0) AS spent, COALESCE(SUM(CASE WHEN amount > 0 THEN amount END), 0) AS income, COUNT(*) AS n
                FROM transactions WHERE month = ?1 AND excluded = 0`).bind(month).first(),
    db.prepare(`SELECT * FROM sync_log ORDER BY id DESC LIMIT 1`).first(),
    db.prepare(`SELECT t.id, t.date, t.description, t.amount, t.category, t.account_id, t.pending, t.installment_number, t.installment_total, a.name AS account_name
                FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id WHERE t.excluded = 0 ORDER BY t.date DESC, t.id LIMIT 40`).all(),
    db.prepare(`SELECT date, bank_total, debt_total, net FROM snapshots ORDER BY date DESC LIMIT 90`).all(),
    getPosition(db, settings),
  ]);

  const spent = new Map(((spendRows.results ?? []) as any[]).map((r) => [r.category as string, { spent: r.spent as number, n: r.n as number }]));
  const budgetRows = ((budgets.results ?? []) as any[]).map((b) => {
    const s = spent.get(b.category)?.spent ?? 0;
    // pct is 0-100+, so the screens can compare it with 85 and 100
    return { category: b.category as string, limit: b.monthly_limit as number, spent: s, remaining: b.monthly_limit - s, pct: b.monthly_limit > 0 ? (s / b.monthly_limit) * 100 : s > 0 ? 101 : 0 };
  });
  const budgeted = new Set(budgetRows.map((b) => b.category));
  const budgetTotal = budgetRows.reduce((t, b) => t + b.limit, 0);
  const budgetSpent = budgetRows.reduce((t, b) => t + b.spent, 0);
  const t = totals as any;

  return {
    month, accounts: (accounts.results ?? []) as any[],
    totals: {
      bank: position.bank, debt: position.debt, overdraft: position.overdraft, debtMonthly: position.debtMonthly, net: position.net,
      spent: t?.spent ?? 0, income: t?.income ?? 0, txnCount: t?.n ?? 0, budgetTotal, budgetSpent, budgetRemaining: budgetTotal - budgetSpent,
    },
    pace: pace(month), budgets: budgetRows,
    unbudgeted: [...spent.entries()].filter(([c]) => !budgeted.has(c)).map(([category, v]) => ({ category, spent: v.spent })),
    debts: position.debts,
    topCategories: [...spent.entries()].map(([category, v]) => ({ category, ...v })).slice(0, 12),
    recent: recent.results ?? [], snapshots: ((snaps.results ?? []) as any[]).reverse(), sync: sync ?? null,
  };
}

/** "You can spend X today": what is left in the budgets, minus regular charges still due from them, over the days left. */
export async function getSimple(env: Env, settings: Settings) {
  const month = cycleKey();
  const [ov, fixed] = await Promise.all([getOverview(env, month, settings), getFixed(env, month)]);
  const budgeted = new Set(ov.budgets.map((b) => b.category));
  const due = fixed.items.filter((i) => !i.paid && i.expected > 0);
  const dueTotal = due.reduce((s, i) => s + i.expected, 0);
  const dueFromBudget = due.filter((i) => budgeted.has(i.category ?? "")).reduce((s, i) => s + i.expected, 0);
  const left = ov.totals.budgetRemaining;
  return {
    hasBudget: ov.budgets.length > 0, perDay: Math.floor((left - dueFromBudget) / ov.pace.daysLeft), left,
    spent: ov.totals.budgetSpent, limit: ov.totals.budgetTotal, daysLeft: ov.pace.daysLeft, monthEnd: ov.pace.end,
    due: due.slice(0, 8).map((i) => ({ description: i.description, amount: i.expected, date: i.dueDate })), dueTotal,
  };
}

export async function getIncome(env: Env, month: string) {
  const since = shiftMonth(month, -6);
  const [now, byMonth, sources] = await Promise.all([
    env.DB.prepare(`SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS n FROM transactions WHERE month = ?1 AND excluded = 0 AND amount > 0`).bind(month).first(),
    env.DB.prepare(`SELECT month, SUM(amount) AS total FROM transactions WHERE excluded = 0 AND amount > 0 AND month >= ?1 AND month <= ?2 GROUP BY month ORDER BY month`).bind(since, month).all(),
    env.DB.prepare(`SELECT description, COUNT(*) AS n, COUNT(DISTINCT month) AS months, AVG(amount) AS avg_amt, MAX(date) AS last_seen, SUM(amount) AS total
                    FROM transactions WHERE excluded = 0 AND amount > 0 AND month >= ?1 AND month <= ?2 GROUP BY description ORDER BY total DESC LIMIT 12`).bind(since, month).all(),
  ]);
  const months = ((byMonth.results ?? []) as any[]).filter((m) => m.month !== month);
  const src = ((sources.results ?? []) as any[]).map((r) => ({ ...r, reliable: r.months >= 3 }));
  return {
    month, thisMonth: (now as any)?.total ?? 0, count: (now as any)?.n ?? 0,
    average: months.length ? months.reduce((s, m) => s + m.total, 0) / months.length : 0,
    // per month, not per deposit: some sources pay twice a month
    reliable: src.filter((s) => s.reliable).reduce((s, r) => s + r.total / r.months, 0),
    byMonth: byMonth.results ?? [], sources: src,
  };
}
