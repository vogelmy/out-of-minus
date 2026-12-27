/**
 * Wealth, planning, organisation and alerts. index.ts has already checked the sign-in, and refused every write in the demo.
 */
import { addDays, cycleKey, dayOf, daysBetween, pace, shiftMonth, today } from "./cycle";
import { getPosition } from "./debts";
import type { Env } from "./env";
import type { Settings } from "./settings";
import { getCashflow, getFixed } from "./forecast";
import { getInstallments, accuracySummary } from "./reconcile";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const all = async (env: Env, sql: string, ...binds: unknown[]) => ((await env.DB.prepare(sql).bind(...binds).all()).results ?? []) as any[];
const first = async (env: Env, sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first()) as any;
const monthNow = () => cycleKey();

/* ---------------------------------------------------------------- generic CRUD */

const TABLES: Record<string, { fields: string[]; pk?: string }> = {
  funds: { fields: ["name", "monthly_target", "balance", "goal_amount", "goal_date", "notes"] },
  assets: { fields: ["name", "type", "provider", "owner", "value", "currency", "monthly_deposit", "management_fee", "liquid_date", "track", "notes"] },
  holdings: { fields: ["symbol", "name", "quantity", "buy_price", "buy_date", "currency", "manual_price", "broker"] },
  policies: { fields: ["name", "type", "provider", "premium_monthly", "match_pattern", "coverage", "renewal_date", "notes"] },
  members: { fields: ["name", "color"] },
  businesses: { fields: ["name", "color"] },
  tags: { fields: ["name", "color", "start_date", "end_date", "budget", "notes"] },
  planned: { fields: ["name", "amount", "date", "category", "status"] },
  account_member: { fields: ["member_id"], pk: "account_id" },
};

async function crud(env: Env, table: string, req: Request, url: URL): Promise<Response> {
  const def = TABLES[table];
  const pk = def.pk ?? "id";
  if (req.method === "GET") return json({ rows: await all(env, `SELECT * FROM ${table} ORDER BY ${pk}`) });
  if (req.method === "DELETE") {
    const id = url.searchParams.get("id");
    if (!id) return json({ error: "id required" }, 400);
    // nothing may stay hidden or attached because of something that no longer exists
    if (table === "businesses") await env.DB.batch([
      env.DB.prepare(`UPDATE transactions SET excluded = 0, exclude_reason = NULL WHERE exclude_reason = 'business' AND id IN (SELECT txn_id FROM txn_business WHERE business_id = ?1)`).bind(id),
      env.DB.prepare(`DELETE FROM txn_business WHERE business_id = ?1`).bind(id),
    ]);
    if (table === "tags") await env.DB.prepare(`DELETE FROM txn_tags WHERE tag_id = ?1`).bind(id).run();
    if (table === "members") await env.DB.batch([
      env.DB.prepare(`DELETE FROM txn_member WHERE member_id = ?1`).bind(id),
      env.DB.prepare(`DELETE FROM account_member WHERE member_id = ?1`).bind(id),
    ]);
    await env.DB.prepare(`DELETE FROM ${table} WHERE ${pk} = ?1`).bind(id).run();
    return json({ ok: true });
  }
  const body = (await req.json()) as Record<string, unknown>;
  const fields = def.fields.filter(f => body[f] !== undefined);
  const vals = fields.map(f => (body[f] === "" ? null : body[f]));
  const withTime = table === "assets";
  if (def.pk) {
    const id = body[def.pk];
    if (!id) return json({ error: `${def.pk} required` }, 400);
    await env.DB.prepare(`INSERT OR REPLACE INTO ${table} (${[def.pk, ...fields].join(",")}) VALUES (${[def.pk, ...fields].map((_, i) => `?${i + 1}`).join(",")})`).bind(id, ...vals).run();
    return json({ ok: true });
  }
  if (body.id) {
    if (!fields.length) return json({ ok: true });
    const sets = fields.map((f, i) => `${f} = ?${i + 1}`).concat(withTime ? [`updated_at = '${new Date().toISOString()}'`] : []);
    await env.DB.prepare(`UPDATE ${table} SET ${sets.join(", ")} WHERE id = ?${fields.length + 1}`).bind(...vals, body.id).run();
    return json({ ok: true, id: body.id });
  }
  if (!fields.length) return json({ error: "nothing to save" }, 400);
  const cols = withTime ? [...fields, "updated_at"] : fields;
  const params = withTime ? [...vals, new Date().toISOString()] : vals;
  const r = await env.DB.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(",")})`).bind(...params).run();
  return json({ ok: true, id: r.meta.last_row_id });
}

/* ------------------------------------------------------------------- quotes */

/** Rough rates, used only until a sync saves a real one (the US sync saves the Bank of Israel dollar rate). */
const FX_FALLBACK: Record<string, number> = { USD: 3.4, EUR: 3.9, GBP: 4.5, ILS: 1 };

async function fetchQuote(symbol: string): Promise<{ price: number; currency: string } | null> {
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`, {
      headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const meta = ((await res.json()) as any)?.chart?.result?.[0]?.meta;
    if (!meta?.regularMarketPrice) return null;
    // Tel Aviv quotes are in agorot
    return meta.currency === "ILA" ? { price: meta.regularMarketPrice / 100, currency: "ILS" } : { price: meta.regularMarketPrice, currency: meta.currency ?? "USD" };
  } catch { return null; }
}

async function fxRate(env: Env, currency: string): Promise<number> {
  if (currency === "ILS") return 1;
  const s = await first(env, `SELECT value FROM settings WHERE key = ?1`, `fx_${currency}`);
  return s ? num(s.value, FX_FALLBACK[currency] ?? 1) : (FX_FALLBACK[currency] ?? 1);
}

async function getInvestments(env: Env) {
  const holdings = await all(env, `SELECT * FROM holdings ORDER BY symbol`);
  const cached = new Map((await all(env, `SELECT * FROM quotes`)).map(q => [q.symbol, q]));
  const out: any[] = [];
  const stale = Date.now() - 15 * 60_000;
  for (const h of holdings) {
    let q = cached.get(h.symbol);
    if (!h.manual_price && (!q || Date.parse(q.fetched_at) < stale)) {
      const fresh = await fetchQuote(h.symbol);
      if (fresh) {
        q = { symbol: h.symbol, price: fresh.price, currency: fresh.currency, fetched_at: new Date().toISOString() };
        await env.DB.prepare(`INSERT OR REPLACE INTO quotes (symbol, price, currency, fetched_at) VALUES (?1,?2,?3,?4)`).bind(q.symbol, q.price, q.currency, q.fetched_at).run();
      }
    }
    const price = h.manual_price ?? q?.price ?? h.buy_price ?? 0;
    const currency = h.manual_price ? h.currency : (q?.currency ?? h.currency);
    const fx = await fxRate(env, currency);
    const value = h.quantity * price * fx;
    const cost = h.buy_price != null ? h.quantity * h.buy_price * (await fxRate(env, h.currency)) : null;
    out.push({
      ...h, price, priceCurrency: currency, valueIls: value, costIls: cost, gain: cost != null ? value - cost : null,
      gainPct: cost ? (value - cost) / cost : null, live: !h.manual_price && !!q, quoteAt: q?.fetched_at ?? null,
    });
  }
  const total = out.reduce((s, h) => s + h.valueIls, 0);
  const cost = out.reduce((s, h) => s + (h.costIls ?? 0), 0);
  return { holdings: out, total, cost, usdRate: await fxRate(env, "USD"), gain: out.some(h => h.costIls != null) ? total - cost : null };
}

/* ----------------------------------------------------------------- net worth */

async function getNetWorth(env: Env, settings: Settings) {
  const [banks, assets, position, snaps, inv] = await Promise.all([
    all(env, `SELECT id, name, balance FROM accounts WHERE type = 'Bank' AND has_balance = 1`),
    all(env, `SELECT * FROM assets ORDER BY value DESC`),
    getPosition(env.DB, settings),
    all(env, `SELECT date, bank_total, debt_total FROM snapshots ORDER BY date`),
    getInvestments(env),
  ]);
  const bankTotal = position.bank, debtTotal = position.debt, debts = position.debts;
  for (const a of assets) a.valueIls = a.value * (await fxRate(env, a.currency || "ILS"));
  const assetTotal = assets.reduce((s, a) => s + a.valueIls, 0);
  const holdingsTotal = inv.total;
  const now = today();
  // property and pensions with no date are not money you can use
  const liquid = assets.filter(a => (a.liquid_date ? a.liquid_date <= now : ["bank_savings", "deposit", "other"].includes(a.type))).reduce((s, a) => s + a.valueIls, 0) + bankTotal + holdingsTotal;
  const byType: Record<string, number> = { Bank: bankTotal, Brokerage: holdingsTotal };
  for (const a of assets) byType[a.type] = (byType[a.type] ?? 0) + a.valueIls;
  const held = assetTotal + holdingsTotal; // assets are stored as a current value only, so history holds them constant
  return {
    totals: { assets: bankTotal + held, liabilities: debtTotal, netWorth: bankTotal + held - debtTotal, liquid },
    byType, banks, assets, debts, holdings: inv.holdings,
    history: snaps.map(s => ({ date: s.date, netWorth: s.bank_total - s.debt_total + held })),
  };
}

/* ---------------------------------------------------------------- insurance */

async function getPolicies(env: Env) {
  const since = addDays(today(), -365);
  const rows = await all(env, `SELECT * FROM policies ORDER BY name`);
  const out = [];
  for (const p of rows) {
    let actual: number | null = null, count = 0, last: string | null = null;
    if (p.match_pattern) {
      const r = await first(env, `SELECT COALESCE(SUM(-amount),0) AS total, COUNT(*) AS n, MAX(date) AS last FROM transactions WHERE amount < 0 AND date >= ?1 AND description LIKE ?2`, since, `%${p.match_pattern}%`);
      actual = r?.total ?? 0; count = r?.n ?? 0; last = r?.last ?? null;
    }
    out.push({ ...p, actualYear: actual, charges: count, lastCharge: last ? String(last).slice(0, 10) : null, daysToRenewal: p.renewal_date ? daysBetween(today(), p.renewal_date) : null });
  }
  return { policies: out, monthly: rows.reduce((s, p) => s + (p.premium_monthly ?? 0), 0) };
}

/* -------------------------------------------------------------------- alerts */

async function getAlerts(env: Env) {
  const alerts: { id: string; severity: "info" | "warning" | "critical"; title: string; message: string; link: string }[] = [];
  const month = monthNow();
  const [sync, ov] = await Promise.all([
    first(env, `SELECT finished_at, status FROM sync_log ORDER BY id DESC LIMIT 1`),
    all(env, `SELECT b.category, b.monthly_limit AS lim, COALESCE(SUM(-t.amount),0) AS spent FROM budgets b LEFT JOIN transactions t ON t.category = b.category AND t.month = ?1 AND t.excluded = 0 AND t.amount < 0 GROUP BY b.category`, month),
  ]);
  if (sync) {
    const hours = (Date.now() - Date.parse(sync.finished_at)) / 3_600_000;
    if (sync.status !== "ok") alerts.push({ id: "sync-failed", severity: "warning", title: "Last bank sync had problems", message: "Some accounts may be out of date.", link: "/" });
    else if (hours > 36) alerts.push({ id: "sync-stale", severity: "warning", title: "Bank data is out of date", message: `Last synced ${Math.round(hours)} hours ago. Run "npm run sync", or check that the computer that syncs is on.`, link: "/" });
  }

  const frac = pace(month).fraction;
  for (const b of ov) {
    if (b.spent > b.lim) alerts.push({ id: `over-${b.category}-${month}`, severity: "warning", title: `${b.category} is over budget`, message: `₪${Math.round(b.spent).toLocaleString("en-US")} spent of ₪${Math.round(b.lim).toLocaleString("en-US")}.`, link: "/budget" });
    else if (frac > 0.3 && b.spent / frac > b.lim * 1.15) alerts.push({ id: `pace-${b.category}-${month}`, severity: "info", title: `${b.category} is on pace to go over`, message: `At this rate it ends the month near ₪${Math.round(b.spent / frac).toLocaleString("en-US")} against a ₪${Math.round(b.lim).toLocaleString("en-US")} budget.`, link: "/budget" });
  }

  const cash = await getCashflow(env);
  if (cash.firstNegative) alerts.push({ id: `short-${cash.firstNegative.date}`, severity: "critical", title: "Your accounts are forecast to go negative", message: `Around ${cash.firstNegative.date} the combined balance reaches ₪${Math.round(cash.firstNegative.balance).toLocaleString("en-US")}. The low point is ₪${Math.round(cash.lowest.balance).toLocaleString("en-US")} on ${cash.lowest.date}.`, link: "/cashflow" });

  const acc = await accuracySummary(env);
  if (acc.unexplained.length) alerts.push({ id: `unexplained-${acc.unexplained.length}`, severity: "info", title: `${acc.unexplained.length} card bill${acc.unexplained.length > 1 ? "s" : ""} nothing explains`, message: "They are left out of spending but no card charges add up to them. They may hide real purchases.", link: "/spend" });

  // unusual charge: much bigger than that merchant's usual
  const recent = await all(env, `SELECT id, description, amount, date FROM transactions WHERE excluded = 0 AND amount <= -400 AND date >= ?1 ORDER BY amount ASC LIMIT 40`, addDays(today(), -14));
  const seenUnusual = new Set<string>();
  // one grouped query for every merchant, not one scan per charge
  const names = [...new Set(recent.map(r => r.description))].slice(0, 40);
  const stats = new Map<string, { n: number; sum: number }>();
  if (names.length) for (const g of await all(env, `SELECT description, COUNT(*) AS n, SUM(-amount) AS sum FROM transactions WHERE amount < 0 AND excluded = 0 AND description IN (${names.map((_, i) => `?${i + 1}`).join(",")}) GROUP BY description`, ...names)) stats.set(g.description, g);
  for (const r of recent) {
    if (seenUnusual.size >= 3 || seenUnusual.has(r.description)) continue;
    const g = stats.get(r.description);
    const hist = g && g.n > 1 ? { n: g.n - 1, a: (g.sum + r.amount) / (g.n - 1) } : null; // everything except this charge
    if (hist && hist.n >= 3 && -r.amount > hist.a * 3) { seenUnusual.add(r.description); alerts.push({ id: `unusual-${r.id}`, severity: "info", title: `Unusually large charge: ${r.description}`, message: `₪${Math.round(-r.amount).toLocaleString("en-US")} on ${String(r.date).slice(0, 10)} versus a usual ₪${Math.round(hist.a).toLocaleString("en-US")}.`, link: "/spend" }); }
  }

  const inst = await getInstallments(env);
  for (const p of inst.plans.filter(p => p.remaining <= 2)) alerts.push({ id: `inst-${p.description}`, severity: "info", title: `${p.description} is almost paid off`, message: `${p.remaining} payment${p.remaining > 1 ? "s" : ""} left. That frees ₪${Math.round(p.installment).toLocaleString("en-US")} a month.`, link: "/spend" });

  const rank = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { alerts };
}

/** When the month is heading for a deficit: where the discretionary cuts are. */
async function getPlan(env: Env) {
  const month = monthNow();
  const frac = Math.max(0.1, pace(month).fraction);
  const [cats, inc, fixed] = await Promise.all([
    all(env, `SELECT t.category, SUM(-t.amount) AS spent, (SELECT AVG(m.s) FROM (SELECT SUM(-amount) AS s FROM transactions WHERE category = t.category AND excluded = 0 AND amount < 0 AND month < ?1 GROUP BY month ORDER BY month DESC LIMIT 6) m) AS typical
         FROM transactions t WHERE t.month = ?1 AND t.excluded = 0 AND t.amount < 0 AND t.category IN (SELECT category FROM budgets) GROUP BY t.category`, month),
    first(env, `SELECT COALESCE(AVG(total),0) AS avg FROM (SELECT SUM(amount) AS total FROM transactions WHERE excluded = 0 AND amount > 0 AND month < ?1 GROUP BY month ORDER BY month DESC LIMIT 6)`, month),
    getFixed(env, month),
  ]);
  const variableSoFar = cats.reduce((s, c) => s + c.spent, 0);
  // early in the month a straight-line projection is noise, so blend what is spent with the usual remainder
  const typicalTotal = cats.reduce((s, c) => s + (c.typical ?? c.spent / frac), 0);
  const projectedVariable = variableSoFar + typicalTotal * (1 - frac);
  // a fixed payment inside a budgeted category is already in projectedVariable
  const budgeted = new Set(cats.map(c => c.category));
  const projected = projectedVariable + fixed.items.filter(i => !budgeted.has(i.category)).reduce((s, i) => s + i.expected, 0);
  const income = inc?.avg ?? 0;
  const gap = projected - income;
  const cuts = cats.map(c => ({ category: c.category, spent: c.spent, projected: c.spent + (c.typical ?? c.spent / frac) * (1 - frac), typical: c.typical ?? c.spent / frac }))
    .map(c => ({ ...c, suggestedCut: Math.max(0, c.projected - c.typical * 0.9) })).filter(c => c.suggestedCut > 20)
    .sort((a, b) => b.suggestedCut - a.suggestedCut).slice(0, 5);
  return { month, income, projectedSpend: projected, fixedExpected: fixed.totals.expected, projectedVariable, gap, isTight: gap > 0, cuts };
}

/* ---------------------------------------------------------------- categories */

async function getCategories(env: Env) {
  const month = monthNow();
  const rows = await all(env, `SELECT category, COUNT(*) AS n, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) AS spend, SUM(CASE WHEN month = ?1 AND amount<0 THEN -amount ELSE 0 END) AS thisMonth
    FROM transactions WHERE excluded = 0 AND date >= ?2 GROUP BY category ORDER BY spend DESC`, month, addDays(today(), -365));
  const budgets = new Map((await all(env, `SELECT category, monthly_limit FROM budgets`)).map(b => [b.category, b.monthly_limit]));
  const rules = await all(env, `SELECT id, pattern, category FROM category_rules ORDER BY id DESC LIMIT 100`);
  return { categories: rows.map(r => ({ ...r, budget: budgets.get(r.category) ?? null })), rules };
}

async function postCategories(env: Env, req: Request) {
  const b = (await req.json()) as any;
  if (b.action === "rename") {
    if (!b.from || !b.to || b.from === b.to) return json({ error: "from and to required" }, 400);
    await env.DB.batch([
      // remembered, so the next sync files new charges under the new name too
      env.DB.prepare(`UPDATE category_renames SET to_name = ?1 WHERE to_name = ?2`).bind(b.to, b.from),
      env.DB.prepare(`DELETE FROM category_renames WHERE from_name = ?1`).bind(b.to),
      env.DB.prepare(`INSERT INTO category_renames (from_name, to_name) VALUES (?1, ?2) ON CONFLICT(from_name) DO UPDATE SET to_name = excluded.to_name`).bind(b.from, b.to),
      env.DB.prepare(`UPDATE transactions SET category = ?1 WHERE category = ?2`).bind(b.to, b.from),
      env.DB.prepare(`UPDATE category_rules SET category = ?1 WHERE category = ?2`).bind(b.to, b.from),
      // keep the larger budget when merging into a category that already has one
      env.DB.prepare(`UPDATE budgets SET monthly_limit = MAX(monthly_limit, (SELECT monthly_limit FROM budgets WHERE category = ?2)) WHERE category = ?1 AND EXISTS (SELECT 1 FROM budgets WHERE category = ?2)`).bind(b.to, b.from),
      env.DB.prepare(`DELETE FROM budgets WHERE category = ?1 AND EXISTS (SELECT 1 FROM budgets WHERE category = ?2)`).bind(b.from, b.to),
      env.DB.prepare(`UPDATE budgets SET category = ?1 WHERE category = ?2`).bind(b.to, b.from),
    ]);
    return json({ ok: true });
  }
  if (b.action === "rule") {
    if (!b.pattern || !b.category) return json({ error: "pattern and category required" }, 400);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO category_rules (pattern, category, created_at) VALUES (?1,?2,?3)`).bind(b.pattern, b.category, new Date().toISOString()),
      env.DB.prepare(`UPDATE transactions SET category = ?1 WHERE description LIKE ?2`).bind(b.category, `%${b.pattern}%`),
    ]);
    return json({ ok: true });
  }
  if (b.action === "delete_rule") { await env.DB.prepare(`DELETE FROM category_rules WHERE id = ?1`).bind(b.id).run(); return json({ ok: true }); }
  return json({ error: "unknown action" }, 400);
}

/* -------------------------------------------------------------- tags, business, members */

async function getEvents(env: Env, id: string | null) {
  const tags = await all(env, `SELECT g.*, (SELECT COUNT(*) FROM txn_tags x WHERE x.tag_id = g.id) AS n,
      (SELECT COALESCE(SUM(-t.amount),0) FROM txn_tags x JOIN transactions t ON t.id = x.txn_id WHERE x.tag_id = g.id AND t.amount < 0 AND t.excluded = 0) AS spent
      FROM tags g ORDER BY COALESCE(g.start_date, '') DESC`);
  if (!id) return { events: tags };
  const txns = await all(env, `SELECT t.id, t.date, t.description, t.amount, t.category FROM txn_tags x JOIN transactions t ON t.id = x.txn_id WHERE x.tag_id = ?1 ORDER BY t.date DESC`, id);
  return { events: tags, transactions: txns };
}

async function getBusinesses(env: Env) {
  const rows = await all(env, `SELECT b.*, COUNT(x.txn_id) AS n, COALESCE(SUM(CASE WHEN t.amount > 0 THEN t.amount END),0) AS income, COALESCE(SUM(CASE WHEN t.amount < 0 THEN -t.amount END),0) AS expenses
    FROM businesses b LEFT JOIN txn_business x ON x.business_id = b.id LEFT JOIN transactions t ON t.id = x.txn_id GROUP BY b.id ORDER BY b.name`);
  const recent = await all(env, `SELECT t.id, t.date, t.description, t.amount, x.business_id FROM txn_business x JOIN transactions t ON t.id = x.txn_id ORDER BY t.date DESC LIMIT 50`);
  return { businesses: rows.map(r => ({ ...r, net: r.income - r.expenses })), recent };
}

async function getMembers(env: Env, month: string) {
  const members = await all(env, `SELECT * FROM members ORDER BY id`);
  const accts = await all(env, `SELECT account_id, member_id FROM account_member`);
  const spend = await all(env, `SELECT COALESCE(m.member_id, am.member_id) AS member_id, SUM(CASE WHEN t.amount < 0 THEN -t.amount ELSE 0 END) AS spent, SUM(CASE WHEN t.amount > 0 THEN t.amount ELSE 0 END) AS income
    FROM transactions t LEFT JOIN txn_member m ON m.txn_id = t.id LEFT JOIN account_member am ON am.account_id = t.account_id
    WHERE t.month = ?1 AND t.excluded = 0 GROUP BY 1`, month);
  return { members, accounts: accts, byMember: spend };
}

/* ------------------------------------------------------------------ savings */

async function getSavings(env: Env) {
  const funds = await all(env, `SELECT * FROM funds ORDER BY id`);
  const months = await all(env, `SELECT month, SUM(CASE WHEN amount>0 THEN amount ELSE 0 END) AS income, SUM(CASE WHEN amount<0 THEN -amount ELSE 0 END) AS spent
    FROM transactions WHERE excluded = 0 AND month < ?1 GROUP BY month ORDER BY month DESC LIMIT 6`, monthNow());
  const income = months.length ? months.reduce((s, m) => s + m.income, 0) / months.length : 0;
  const spent = months.length ? months.reduce((s, m) => s + m.spent, 0) / months.length : 0;
  const capacity = income - spent;
  const targets = funds.reduce((s, f) => s + (f.monthly_target ?? 0), 0);
  return {
    funds: funds.map(f => {
      const left = f.goal_amount != null ? Math.max(0, f.goal_amount - f.balance) : null;
      const monthsToGoal = left != null && f.monthly_target > 0 ? Math.ceil(left / f.monthly_target) : null;
      return { ...f, remaining: left, monthsToGoal, onTrack: f.goal_date && monthsToGoal != null ? shiftMonth(today().slice(0, 7), monthsToGoal) <= String(f.goal_date).slice(0, 7) : null };
    }),
    capacity: { income, spent, monthly: capacity, targets, unallocated: capacity - targets, months: months.length },
  };
}

/* --------------------------------------------------------------- entry point */

export async function handleExtra(req: Request, env: Env, url: URL, settings: Settings): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/")) return null;
  const name = path.slice(5);
  const write = req.method !== "GET";

  if (name.startsWith("crud/")) {
    const table = name.slice(5);
    if (!TABLES[table]) return json({ error: "unknown table" }, 404);
    return crud(env, table, req, url);
  }
  switch (name) {
    case "cashflow": return json(await getCashflow(env));
    case "fixed": return json(await getFixed(env, url.searchParams.get("month") || monthNow()));
    case "networth": return json(await getNetWorth(env, settings));
    case "investments": return json(await getInvestments(env));
    case "policies": return json(await getPolicies(env));
    case "alerts": return json(await getAlerts(env));
    case "plan": return json(await getPlan(env));
    case "savings": return json(await getSavings(env));
    case "businesses": return json(await getBusinesses(env));
    case "members": return json(await getMembers(env, url.searchParams.get("month") || monthNow()));
    case "events": return json(await getEvents(env, url.searchParams.get("id")));
    case "categories":
      if (req.method === "GET") return json(await getCategories(env));
      return postCategories(env, req);
    case "events/attach": {
      const b = (await req.json()) as any;
      const tag = await first(env, `SELECT * FROM tags WHERE id = ?1`, b.tag_id);
      if (!tag) return json({ error: "no such event" }, 404);
      if (b.detach) { await env.DB.prepare(`DELETE FROM txn_tags WHERE tag_id = ?1 AND txn_id = ?2`).bind(b.tag_id, b.txn_id).run(); return json({ ok: true }); }
      if (b.txn_id) await env.DB.prepare(`INSERT OR IGNORE INTO txn_tags (txn_id, tag_id) VALUES (?1,?2)`).bind(b.txn_id, b.tag_id).run();
      else if (tag.start_date && tag.end_date) await env.DB.prepare(`INSERT OR IGNORE INTO txn_tags (txn_id, tag_id) SELECT id, ?1 FROM transactions WHERE excluded = 0 AND amount < 0 AND date >= ?2 AND date <= ?3`).bind(b.tag_id, tag.start_date, tag.end_date).run();
      else return json({ error: "give a transaction or set the event's dates" }, 400);
      return json({ ok: true });
    }
    case "txn-meta": {
      const b = (await req.json()) as any;
      if (!b.id) return json({ error: "id required" }, 400);
      if ("business_id" in b) {
        if (b.business_id) {
          await env.DB.batch([
            env.DB.prepare(`INSERT OR REPLACE INTO txn_business (txn_id, business_id) VALUES (?1,?2)`).bind(b.id, b.business_id),
            env.DB.prepare(`UPDATE transactions SET excluded = 1, exclude_reason = 'business' WHERE id = ?1`).bind(b.id),
          ]);
        } else {
          await env.DB.batch([
            env.DB.prepare(`DELETE FROM txn_business WHERE txn_id = ?1`).bind(b.id),
            env.DB.prepare(`UPDATE transactions SET excluded = 0, exclude_reason = NULL WHERE id = ?1 AND exclude_reason = 'business'`).bind(b.id),
          ]);
        }
      }
      if ("member_id" in b) {
        if (b.member_id) await env.DB.prepare(`INSERT OR REPLACE INTO txn_member (txn_id, member_id) VALUES (?1,?2)`).bind(b.id, b.member_id).run();
        else await env.DB.prepare(`DELETE FROM txn_member WHERE txn_id = ?1`).bind(b.id).run();
      }
      return json({ ok: true });
    }
    case "manual": {
      if (!write) return json({ transactions: await all(env, `SELECT id, date, description, amount, category FROM transactions WHERE id LIKE 'manual-%' ORDER BY date DESC LIMIT 100`) });
      if (req.method === "DELETE") {
        const id = url.searchParams.get("id") ?? "";
        if (!id.startsWith("manual-")) return json({ error: "only manual entries can be deleted" }, 400);
        await env.DB.prepare(`DELETE FROM transactions WHERE id = ?1`).bind(id).run();
        return json({ ok: true });
      }
      const b = (await req.json()) as any;
      const amount = num(b.amount, NaN);
      if (!b.description || !Number.isFinite(amount) || !b.date) return json({ error: "date, description and amount required" }, 400);
      await env.DB.prepare(`INSERT OR IGNORE INTO accounts (id, name, institution, type, balance, has_balance, updated_at) VALUES ('manual:cash','Cash & manual entries','Manual','Manual',NULL,0,?1)`).bind(new Date().toISOString()).run();
      const id = `manual-${crypto.randomUUID()}`;
      await env.DB.prepare(`INSERT INTO transactions (id, account_id, date, month, description, amount, category, pending, excluded, created_at) VALUES (?1,'manual:cash',?2,?3,?4,?5,?6,0,0,?7)`)
        .bind(id, dayOf(String(b.date)), cycleKey(String(b.date)), b.description, -Math.abs(amount) * (b.income ? -1 : 1), b.category || "Uncategorized", new Date().toISOString()).run();
      return json({ ok: true, id });
    }
  }
  return null;
}
