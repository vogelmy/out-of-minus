import { cycleKey, pace, shiftMonth as shift } from "./cycle";
import { getFixed } from "./forecast";
import type { Env } from "./env";
/**
 * The "actually help me spend less" features: day-of-week pattern, duplicate
 * subscription detection, a can-I-afford-this check, and the single best action.
 */
import { getSaveIdeas, type Ctx } from "./insights";

const nis = (n: number) => "₪" + Math.round(Math.abs(n)).toLocaleString("en-US");

/* ------------------------------------------------------- day-of-week pattern */

/** Rent is not a Tuesday habit: costs with a fixed date say nothing about which days you spend on. */
const FIXED_KINDS = ["Rent & Housing", "Loan & Mortgage", "Insurance", "Municipality & Gov", "Education", "Bank fees", "Fuel & Utilities", "Utilities", "Telecom", "Charity", "Institutions"].map((c) => `'${c}'`).join(",");

export async function getDayPattern(env: Ctx, month: string) {
  const since = shift(month, -3);
  const rows = await env.DB.prepare(
    `SELECT CAST(strftime('%w', date) AS INTEGER) AS dow,
            SUM(-amount) AS spent, COUNT(*) AS n
     FROM transactions
     WHERE excluded=0 AND amount<0 AND COALESCE(category,'') NOT IN (${FIXED_KINDS}) AND month>=?1 AND month<=?2
     GROUP BY dow ORDER BY dow`
  ).bind(since, month).all();

  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const map = new Map<number, any>();
  for (const r of (rows.results ?? []) as any[]) map.set(r.dow, r);

  const days = names.map((name, i) => {
    const r = map.get(i);
    return { dow: i, name, spent: r?.spent ?? 0, n: r?.n ?? 0 };
  });

  const total = days.reduce((s, d) => s + d.spent, 0);
  const avg = total / 7;
  const sorted = days.slice().sort((a, b) => b.spent - a.spent);

  return {
    days: days.map((d) => ({ ...d, vsAverage: d.spent - avg, share: total ? d.spent / total : 0 })),
    total,
    average: avg,
    worst: sorted[0],
    best: sorted[sorted.length - 1],
  };
}

/* -------------------------------------------------- duplicate subscriptions */

export async function findDuplicates(env: Ctx) {
  // The same merchant billing more than once inside a month, repeatedly.
  const doubled = await env.DB.prepare(
    `SELECT description, month, COUNT(*) AS hits, AVG(-amount) AS avg_amt
     FROM transactions
     WHERE excluded=0 AND amount<0 AND -amount>=25 AND category NOT IN ('Charity','Institutions')
     GROUP BY description, month, CAST(-amount AS INTEGER)
     HAVING hits>=2`
  ).all();

  const byDesc = new Map<string, { months: Set<string>; avg: number }>();
  for (const r of (doubled.results ?? []) as any[]) {
    const e = byDesc.get(r.description) ?? { months: new Set<string>(), avg: r.avg_amt };
    e.months.add(r.month);
    e.avg = r.avg_amt;
    byDesc.set(r.description, e);
  }

  const repeats = [...byDesc.entries()]
    .filter(([, v]) => v.months.size >= 2)
    .map(([description, v]) => ({
      kind: "billed twice",
      description,
      months: v.months.size,
      avg_amt: v.avg,
      annualWaste: v.avg * 12,
    }))
    .sort((a, b) => b.annualWaste - a.annualWaste);

  // Two different merchants charging an identical amount every month — often the
  // same service being paid for twice.
  const monthly = await env.DB.prepare(
    `SELECT description, COUNT(DISTINCT month) AS months, ROUND(AVG(-amount),2) AS avg_amt
     FROM transactions
     WHERE excluded=0 AND amount<0
       AND category NOT IN ('Uncategorized','Rent & Housing','Loan & Mortgage',
                            'Charity','Institutions')
     GROUP BY description HAVING months>=3 AND avg_amt>=25`
  ).all();

  const byAmount = new Map<number, any[]>();
  for (const r of (monthly.results ?? []) as any[]) {
    const k = Math.round(r.avg_amt);
    byAmount.set(k, [...(byAmount.get(k) ?? []), r]);
  }
  const twins: any[] = [];
  for (const [amount, list] of byAmount) {
    if (list.length >= 2) {
      twins.push({
        kind: "same price, different merchants",
        amount,
        annualWaste: amount * 12,
        merchants: list.map((l) => l.description).slice(0, 4),
      });
    }
  }

  return {
    repeats: repeats.slice(0, 8),
    twins: twins.sort((a, b) => b.annualWaste - a.annualWaste).slice(0, 6),
  };
}

/* ------------------------------------------------------- can I afford this? */

export async function checkPurchase(env: Ctx, amount: number, category?: string) {
  const month = cycleKey();
  const { daysLeft } = pace(month);

  const [bankRow, budgetRow, spentRow, fixed, budgets] = await Promise.all([
    env.DB.prepare(
      `SELECT COALESCE(SUM(balance),0) AS v FROM accounts WHERE type='Bank' AND has_balance=1`
    ).first(),
    category
      ? env.DB.prepare(`SELECT monthly_limit FROM budgets WHERE category=?1`).bind(category).first()
      : env.DB.prepare(`SELECT COALESCE(SUM(monthly_limit),0) AS monthly_limit FROM budgets`).first(),
    category
      ? env.DB.prepare(
          `SELECT COALESCE(SUM(-amount),0) AS v FROM transactions
           WHERE excluded=0 AND amount<0 AND month=?1 AND category=?2`
        ).bind(month, category).first()
      : env.DB.prepare(
          // only categories that actually have a budget, so this matches the
          // "left to spend" figure shown everywhere else
          `SELECT COALESCE(SUM(-amount),0) AS v FROM transactions
           WHERE excluded=0 AND amount<0 AND month=?1
             AND category IN (SELECT category FROM budgets)`
        ).bind(month).first(),
    getFixed(env as Env, month),
    env.DB.prepare(`SELECT category FROM budgets`).all(),
  ]);

  // regular charges still due before the month ends, out of the same budget
  const inBudget = new Set(category ? [category] : ((budgets.results ?? []) as any[]).map((b) => b.category));
  const committed = fixed.items.filter((i) => !i.paid && inBudget.has(i.category ?? ""));
  const committedTotal = committed.reduce((s, i) => s + i.expected, 0);
  const limit = (budgetRow as any)?.monthly_limit ?? 0;
  const spent = (spentRow as any)?.v ?? 0;
  const budgetLeft = limit - spent;
  const bank = (bankRow as any)?.v ?? 0;

  const afterBudget = budgetLeft - amount;
  const afterEverything = afterBudget - committedTotal;

  let verdict: string, reason: string;
  if (afterEverything >= 0) {
    verdict = "yes";
    reason = `Leaves ${nis(afterEverything)} even after the ${nis(committedTotal)} of regular charges still due this month.`;
  } else if (afterBudget >= 0) {
    verdict = "tight";
    reason = `It fits the budget, but ${nis(committedTotal)} of regular charges are still due — you would finish the month ${nis(-afterEverything)} short.`;
  } else {
    verdict = "no";
    reason = `That is ${nis(-afterBudget)} more than is left${category ? " for " + category : ""} this month.`;
  }
  if (bank < 0) reason += ` The accounts are also ${nis(-bank)} overdrawn already.`;

  return {
    amount, category: category ?? null, verdict, reason,
    budgetLeft, committedTotal, daysLeft, bank,
    committed: committed.slice(0, 8),
  };
}

/* ----------------------------------------------- the single best next action */

export async function getOneThing(env: Ctx, month: string) {
  const [save, dupes, day] = await Promise.all([
    getSaveIdeas(env, month),
    findDuplicates(env),
    getDayPattern(env, month),
  ]);

  const ideas: { title: string; detail: string; annual: number }[] = [];

  const topDupe: any = [...dupes.repeats, ...dupes.twins][0];
  if (topDupe) {
    ideas.push(
      topDupe.description
        ? {
            title: `Check "${topDupe.description}" — it bills twice in the same month`,
            detail: `Seen doubled in ${topDupe.months} different months at about ${nis(topDupe.avg_amt)} each time. If the second charge is a mistake that is ${nis(topDupe.annualWaste)} a year.`,
            annual: topDupe.annualWaste,
          }
        : {
            title: `Two merchants both charge exactly ${nis(topDupe.amount)} every month`,
            detail: `${topDupe.merchants.join(" and ")}. If one is a duplicate of the other, cancelling it saves ${nis(topDupe.annualWaste)} a year.`,
            annual: topDupe.annualWaste,
          }
    );
  }

  const habit: any = save.habits[0];
  if (habit) {
    const perYear = (habit.total / 3) * 12;
    ideas.push({
      title: `Cut ${habit.description} by a quarter`,
      detail: `${habit.n} visits in three months at about ${nis(habit.avg_amt)} each, roughly ${nis(perYear)} a year. Going one time in four fewer saves ${nis(perYear * 0.25)}.`,
      annual: perYear * 0.25,
    });
  }

  const hot: any = save.movers.find((m: any) => m.diff > 200);
  if (hot) {
    ideas.push({
      title: `${hot.category} is running hot`,
      detail: `${nis(hot.spent)} this month against your usual ${nis(hot.usual)}. Getting back to normal is ${nis(hot.diff)} now and ${nis(hot.diff * 12)} a year if it has become the new habit.`,
      annual: hot.diff * 12,
    });
  }

  const small: any = save.small;
  if (small && small.total > 0) {
    const perYear = (small.total / 3) * 12;
    ideas.push({
      title: "The small charges are the quiet leak",
      detail: `${small.n} payments under ₪60 in three months, ${nis(perYear)} a year. Halving them is ${nis(perYear / 2)}.`,
      annual: perYear / 2,
    });
  }

  if (day.worst && day.worst.spent > day.average) {
    const excess = day.worst.spent - day.average;
    ideas.push({
      title: `${day.worst.name} is your most expensive day`,
      detail: `${nis(day.worst.spent)} over the last few months, ${nis(excess)} more than a typical day. Planning ${day.worst.name} in advance is worth about ${nis((excess / 3) * 12)} a year.`,
      annual: (excess / 3) * 12,
    });
  }

  ideas.sort((a, b) => b.annual - a.annual);
  return { best: ideas[0] ?? null, alternatives: ideas.slice(1, 4) };
}
