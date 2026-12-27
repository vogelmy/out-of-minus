/**
 * Trends, the review/teach queue, and the spending-reduction ideas.
 * Everything here is read-only except applyReviewAnswer.
 */

import { shiftMonth } from "./cycle";

export interface Ctx {
  DB: D1Database;
}

const shift = shiftMonth;

/* ------------------------------------------------------------------ trends */

export async function getTrends(env: Ctx, month: string) {
  const from = shift(month, -23);

  const [months, byCat, years] = await Promise.all([
    env.DB.prepare(
      `SELECT month,
              COALESCE(SUM(CASE WHEN amount<0 THEN -amount END),0) AS spent,
              COALESCE(SUM(CASE WHEN amount>0 THEN  amount END),0) AS income,
              COUNT(*) AS n
       FROM transactions WHERE excluded=0 AND month>=?1 AND month<=?2
       GROUP BY month ORDER BY month`
    ).bind(from, month).all(),
    env.DB.prepare(
      `SELECT month, category, SUM(-amount) AS spent
       FROM transactions WHERE excluded=0 AND amount<0 AND month>=?1 AND month<=?2
       GROUP BY month, category`
    ).bind(shift(month, -13), month).all(),
    env.DB.prepare(
      `SELECT substr(month,1,4) AS year,
              COALESCE(SUM(CASE WHEN amount<0 THEN -amount END),0) AS spent,
              COALESCE(SUM(CASE WHEN amount>0 THEN  amount END),0) AS income,
              COUNT(DISTINCT month) AS months
       FROM transactions WHERE excluded=0 GROUP BY year ORDER BY year DESC`
    ).all(),
  ]);

  const rows = (months.results ?? []) as any[];
  const cat = (byCat.results ?? []) as any[];

  // this month vs the same categories last month
  const prev = shift(month, -1);
  const nowMap = new Map<string, number>();
  const prevMap = new Map<string, number>();
  for (const r of cat) {
    if (r.month === month) nowMap.set(r.category, r.spent);
    if (r.month === prev) prevMap.set(r.category, r.spent);
  }
  const keys = new Set([...nowMap.keys(), ...prevMap.keys()]);
  const compare = [...keys]
    .map((c) => {
      const a = nowMap.get(c) ?? 0;
      const b = prevMap.get(c) ?? 0;
      return { category: c, now: a, prev: b, diff: a - b };
    })
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));

  return {
    month,
    prevMonth: prev,
    months: rows,
    compare,
    years: (years.results ?? []) as any[],
  };
}

/* ------------------------------------------------- spending-reduction ideas */
// Charity is a choice, not a leak: it is left out of every "spend less" idea on purpose.

export async function getSaveIdeas(env: Ctx, month: string) {
  const since12 = shift(month, -12);
  const since3 = shift(month, -3);
  const since6 = shift(month, -6);

  const [catAvg, thisMonth, freq, small, subs] = await Promise.all([
    env.DB.prepare(
      `SELECT category, SUM(-amount)/COUNT(DISTINCT month) AS avg_month, COUNT(DISTINCT month) AS months
       FROM transactions WHERE excluded=0 AND amount<0 AND month>=?1 AND month<?2
         AND category NOT IN ('Charity','Institutions')
       GROUP BY category HAVING months>=3`
    ).bind(since12, month).all(),
    env.DB.prepare(
      `SELECT category, SUM(-amount) AS spent FROM transactions
       WHERE excluded=0 AND amount<0 AND month=?1 GROUP BY category`
    ).bind(month).all(),
    // merchants visited often — habit spending, the easiest thing to change
    env.DB.prepare(
      `SELECT description, COUNT(*) AS n, SUM(-amount) AS total, AVG(-amount) AS avg_amt
       FROM transactions WHERE excluded=0 AND amount<0 AND month>=?1 AND category NOT IN ('Charity','Institutions')
       GROUP BY description HAVING n>=8 ORDER BY total DESC LIMIT 12`
    ).bind(since3).all(),
    // lots of little charges that quietly add up
    env.DB.prepare(
      `SELECT COUNT(*) AS n, SUM(-amount) AS total FROM transactions
       WHERE excluded=0 AND amount<0 AND -amount<=60 AND month>=?1 AND category NOT IN ('Charity','Institutions')`
    ).bind(since3).first(),
    env.DB.prepare(
      `SELECT description, COUNT(DISTINCT month) AS months, COUNT(*) AS n, AVG(-amount) AS avg_amt
       FROM transactions
       WHERE excluded=0 AND amount<0
         AND category NOT IN ('Rent & Housing','Loan & Mortgage','Uncategorized','Charity','Institutions') AND month>=?1
         AND description NOT LIKE '%משכנתא%' AND description NOT LIKE '%הלוואה%'
       GROUP BY description HAVING months>=3 AND n<=months*1.5 ORDER BY avg_amt DESC LIMIT 40`
    ).bind(since6).all(),
  ]);

  const avgMap = new Map<string, number>();
  for (const r of (catAvg.results ?? []) as any[]) avgMap.set(r.category, r.avg_month);

  // where this month is running hot compared with your own normal
  const movers = ((thisMonth.results ?? []) as any[])
    .map((r) => {
      const usual = avgMap.get(r.category) ?? 0;
      return { category: r.category, spent: r.spent, usual, diff: r.spent - usual };
    })
    // rent, loans and unlabelled money are not choices you make each month —
    // telling someone "Uncategorized is running hot" is useless advice
    .filter((r) => r.usual > 0 &&
      !["Uncategorized", "Transfers", "Rent & Housing", "Loan & Mortgage"].includes(r.category))
    .sort((a, b) => b.diff - a.diff);

  const subsList = (subs.results ?? []) as any[];
  const subsMonthly = subsList.reduce((s, r) => s + r.avg_amt, 0);

  return {
    month,
    movers: movers.slice(0, 8),
    savers: movers.filter((m) => m.diff < 0).slice(-5).reverse(),
    habits: (freq.results ?? []) as any[],
    small: small ?? { n: 0, total: 0 },
    subscriptions: { count: subsList.length, monthly: subsMonthly, annual: subsMonthly * 12, top: subsList.slice(0, 10) },
  };
}

/* ------------------------------------------------------------- review queue */

export async function getReviewQueue(env: Ctx) {
  const [unknown, big, answered] = await Promise.all([
    // biggest chunks of money we cannot describe
    env.DB.prepare(
      `SELECT description, COUNT(*) AS n, SUM(-amount) AS total, AVG(-amount) AS avg_amt,
              MAX(date) AS last_seen
       FROM transactions
       WHERE excluded=0 AND amount<0 AND (category='Uncategorized' OR category='Misc')
       GROUP BY description ORDER BY total DESC LIMIT 40`
    ).all(),
    // one-off large payments worth a label
    env.DB.prepare(
      `SELECT description, COUNT(*) AS n, SUM(-amount) AS total, AVG(-amount) AS avg_amt,
              MAX(date) AS last_seen
       FROM transactions
       WHERE excluded=0 AND amount<-1200 AND category IN ('Uncategorized','Misc','Transfers')
       GROUP BY description ORDER BY total DESC LIMIT 20`
    ).all(),
    env.DB.prepare(`SELECT key FROM review_log`).all(),
  ]);

  const done = new Set(((answered.results ?? []) as any[]).map((r) => r.key));
  const seen = new Set<string>();
  const q: any[] = [];

  const push = (r: any, why: string) => {
    const key = String(r.description || "").trim();
    if (!key || done.has(key) || seen.has(key)) return;
    seen.add(key);
    q.push({
      key,
      why,
      n: r.n,
      total: r.total,
      avg: r.avg_amt,
      last_seen: r.last_seen,
    });
  };

  for (const r of (big.results ?? []) as any[]) push(r, "large");
  for (const r of (unknown.results ?? []) as any[]) push(r, "unlabelled");

  return { questions: q.slice(0, 25), remaining: q.length };
}

/** Turn an answer into a rule and apply it to what is already stored. */
export async function applyReviewAnswer(
  env: Ctx,
  body: { key: string; action: string; value?: string; note?: string }
): Promise<{ ok: boolean; message: string }> {
  const key = String(body.key || "").trim();
  if (!key) return { ok: false, message: "missing key" };
  const now = new Date().toISOString();
  // the question was about one exact description, so % and _ in it must not act as wildcards
  const like = "%" + key.replace(/[\\%_]/g, "\\$&") + "%";
  let message = "";

  if (body.action === "category" && body.value) {
    await env.DB.prepare(
      `INSERT INTO category_rules (pattern, category, created_at) VALUES (?1,?2,?3)`
    ).bind(key, body.value, now).run();
    const r = await env.DB.prepare(
      `UPDATE transactions SET category=?2 WHERE description LIKE ?1 ESCAPE '\\'`
    ).bind(like, body.value).run();
    message = `Filed under ${body.value} — ${(r.meta as any)?.changes ?? 0} transactions updated.`;
  } else if (body.action === "exclude") {
    const reason = body.value || "internal_transfer";
    await env.DB.prepare(
      `INSERT INTO exclusion_rules (pattern, reason) VALUES (?1,?2)`
    ).bind(key, reason).run();
    const r = await env.DB.prepare(
      `UPDATE transactions SET excluded=1, exclude_reason=?2 WHERE excluded=0 AND description LIKE ?1 ESCAPE '\\'`
    ).bind(like, reason).run();
    message = `No longer counted as spending — ${(r.meta as any)?.changes ?? 0} transactions updated.`;
  } else if (body.action === "skip") {
    message = "Skipped.";
  } else {
    return { ok: false, message: "unknown action" };
  }

  await env.DB.prepare(
    `INSERT INTO review_log (key,action,value,note,answered_at) VALUES (?1,?2,?3,?4,?5)
     ON CONFLICT(key) DO UPDATE SET action=excluded.action, value=excluded.value,
       note=excluded.note, answered_at=excluded.answered_at`
  ).bind(key, body.action, body.value ?? null, body.note ?? null, now).run();

  return { ok: true, message };
}
