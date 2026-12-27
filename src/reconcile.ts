import { addDays, cycleKey, shiftMonth } from "./cycle";
/**
 * Reconciliation: decides which rows are real spending and which are money merely moving.
 *
 *  1. Own-account transfers  — a debit on one bank account and an equal credit on another a few days
 *     apart are the same money twice; both are excluded as `paired_transfer` and linked.
 *  2. Card bills — a bank row the exclusion rules call a `card_bill` is only safe to ignore if a card
 *     explains it. Either one card charge of exactly that amount just before it (debit-card style), or
 *     the previous month's charges on the cards of one institution add up to it. Bills nothing explains
 *     are recorded as unexplained so they can be reviewed instead of silently hiding real spending.
 *
 * The scraper does not keep the card statement ("processed") date, so statement matching works on
 * calendar months with a tolerance rather than exact charge dates.
 *
 * Idempotent: every run clears what it set earlier and recomputes. User rules (exclusion_rules) and
 * manual review answers are never overridden — only rows with no exclusion, or an exclusion this module
 * made, are touched.
 */
import type { Env } from "./env";
import { loadSettings } from "./settings";

interface Row {
  id: string; account_id: string; date: string; month: string; description: string; amount: number;
  excluded: number; exclude_reason: string | null;
}
interface Acct { id: string; type: string | null; institution: string | null }

const DAY = 86_400_000;
const t = (d: string) => Date.parse(d);
const TRANSFER_MIN = 50;
const TRANSFER_MAX_LAG_DAYS = 3;
const STATEMENT_TOLERANCE = 0.15;

/** With no card connected, the bill is the only trace of card spending, so it counts unless the household said no. */
const countsBills = (choice: boolean | null, cards: number) => choice ?? cards === 0;

export interface ReconcileResult {
  countingUnexplained: boolean;
  transfersPaired: number;
  billsTotal: number;
  billsExact: number;
  billsStatement: number;
  billsUnexplained: number;
  unexplained: { id: string; date: string; description: string; amount: number }[];
}

function* subsets<T>(items: T[]): Generator<T[]> {
  for (let mask = 1; mask < 1 << items.length; mask++) yield items.filter((_, i) => mask & (1 << i));
}

export async function reconcile(env: Env): Promise<ReconcileResult> {
  const db = env.DB;
  const accounts = ((await db.prepare(`SELECT id, type, institution FROM accounts`).all()).results ?? []) as unknown as Acct[];
  const isBank = new Set(accounts.filter(a => a.type === "Bank").map(a => a.id));
  const cards = accounts.filter(a => a.type === "Credit Card");

  // 1. clear everything this module set last time
  await db.batch([
    db.prepare(`UPDATE transactions SET excluded = 0, exclude_reason = NULL WHERE exclude_reason = 'paired_transfer'`),
    db.prepare(`UPDATE transactions SET kind = NULL, matched_txn_id = NULL WHERE kind IS NOT NULL OR matched_txn_id IS NOT NULL`),
    db.prepare(`DELETE FROM recon_links`),
    db.prepare(`UPDATE transactions SET excluded = 0, exclude_reason = NULL WHERE exclude_reason = 'business'`),
    // put back bills an earlier run chose to count as spending; they are re-judged below
    db.prepare(`UPDATE transactions SET excluded = 1, exclude_reason = 'card_bill' WHERE exclude_reason = 'unexplained_bill'`),
  ]);

  const rows = ((await db.prepare(
    `SELECT id, account_id, date, month, description, amount, excluded, exclude_reason FROM transactions`
  ).all()).results ?? []) as unknown as Row[];

  const stmts: D1PreparedStatement[] = [];

  /* ---- 1. own-account transfers (bank <-> bank) ---------------------------------------------- */
  const free = rows.filter(r => isBank.has(r.account_id) && !r.excluded && Math.abs(r.amount) >= TRANSFER_MIN);
  const outs = free.filter(r => r.amount < 0).sort((a, b) => t(a.date) - t(b.date));
  const ins = free.filter(r => r.amount > 0);
  const used = new Set<string>();
  let paired = 0;
  for (const o of outs) {
    const match = ins
      .filter(i => !used.has(i.id) && i.account_id !== o.account_id && Math.abs(i.amount + o.amount) < 0.005
        && Math.abs(t(i.date) - t(o.date)) <= TRANSFER_MAX_LAG_DAYS * DAY)
      .sort((a, b) => Math.abs(t(a.date) - t(o.date)) - Math.abs(t(b.date) - t(o.date)))[0];
    if (!match) continue;
    used.add(match.id);
    paired++;
    for (const [a, b] of [[o, match], [match, o]] as [Row, Row][]) {
      stmts.push(db.prepare(
        `UPDATE transactions SET excluded = 1, exclude_reason = 'paired_transfer', kind = 'transfer', matched_txn_id = ?1 WHERE id = ?2`
      ).bind(b.id, a.id));
    }
  }

  /* ---- 2. card bills -------------------------------------------------------------------------- */
  const bills = rows.filter(r => isBank.has(r.account_id) && r.exclude_reason === "card_bill" && r.amount < 0);
  const cardRows = rows.filter(r => !isBank.has(r.account_id) && r.amount < 0 && cards.some(c => c.id === r.account_id));
  const monthSum = new Map<string, number>(); // `${card}|${calendar month}` -> total spent
  for (const r of cardRows) {
    const k = `${r.account_id}|${r.date.slice(0, 7)}`;
    monthSum.set(k, (monthSum.get(k) ?? 0) + -r.amount);
  }
  const usedCard = new Set<string>();
  let exact = 0, statement = 0;
  const unexplained: ReconcileResult["unexplained"] = [];

  for (const b of bills) {
    const bill = -b.amount;
    const bt = t(b.date);
    let method: "exact" | "statement" | "none" = "none";
    let linked: string[] = [];
    let explained = 0;

    // exact: one card charge of the same amount just before the bill. When the bill names a card (its last 4 digits)
    // only that card can explain it, and it may have posted weeks after the purchase.
    const suffix = b.description.match(/(?<!\d)(\d{4})(?!\d)/)?.[1];
    const named = suffix ? cards.filter(c => c.id.endsWith(suffix)).map(c => c.id) : [];
    const maxLag = named.length ? 45 * DAY : 5 * DAY;
    const one = cardRows
      .filter(c => !usedCard.has(c.id) && (!named.length || named.includes(c.account_id)) && Math.abs(c.amount - b.amount) < 0.005 && bt - t(c.date) >= -DAY && bt - t(c.date) <= maxLag)
      .sort((a, c) => Math.abs(bt - t(a.date)) - Math.abs(bt - t(c.date)))[0];
    if (one) {
      usedCard.add(one.id);
      method = "exact"; linked = [one.account_id]; explained = bill; exact++;
      stmts.push(db.prepare(`UPDATE transactions SET kind = 'card_payment', matched_txn_id = ?1 WHERE id = ?2`).bind(one.id, b.id));
      stmts.push(db.prepare(`UPDATE transactions SET matched_txn_id = ?1 WHERE id = ?2`).bind(b.id, one.id));
    } else if (bill >= 300) {
      // statement: last month's charges on the cards of one institution add up to the bill
      const thisMonth = b.date.slice(0, 7);
      const prevMonth = shiftMonth(thisMonth, -1);
      const byInst = new Map<string, Acct[]>();
      for (const c of cards) byInst.set(c.institution ?? "?", [...(byInst.get(c.institution ?? "?") ?? []), c]);
      let best: { cards: Acct[]; total: number; err: number } | null = null;
      for (const group of byInst.values()) {
        for (const sub of subsets(group.slice(0, 10))) {
          for (const m of [prevMonth, thisMonth]) {
            const total = sub.reduce((s, c) => s + (monthSum.get(`${c.id}|${m}`) ?? 0), 0);
            if (total <= 0) continue;
            const err = Math.abs(total - bill) / bill;
            if (err <= STATEMENT_TOLERANCE && (!best || err < best.err)) best = { cards: sub, total, err };
          }
        }
      }
      if (best) { method = "statement"; linked = best.cards.map(c => c.id); explained = best.total; statement++;
        stmts.push(db.prepare(`UPDATE transactions SET kind = 'card_payment' WHERE id = ?1`).bind(b.id)); }
    }
    if (method === "none") unexplained.push({ id: b.id, date: b.date.slice(0, 10), description: b.description, amount: b.amount });
    stmts.push(db.prepare(
      `INSERT INTO recon_links (bank_txn_id, card_account_ids, method, bill, explained_amount, checked_at) VALUES (?1,?2,?3,?4,?5,?6)`
    ).bind(b.id, linked.join(",") || null, method, bill, explained, new Date().toISOString()));
  }

  // a bill no synced card explains may be the only record of that spending
  const countUnexplained = countsBills((await loadSettings(db)).countUnexplainedBills, cards.length);
  if (countUnexplained) {
    for (const u of unexplained) stmts.push(db.prepare(`UPDATE transactions SET excluded = 0, exclude_reason = 'unexplained_bill' WHERE id = ?1`).bind(u.id));
  }

  // business transactions stay out of household totals; txn_business survives re-syncs, the exclusion does not
  stmts.push(db.prepare(`UPDATE transactions SET excluded = 1, exclude_reason = 'business' WHERE id IN (SELECT txn_id FROM txn_business)`));

  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));

  return {
    transfersPaired: paired,
    billsTotal: bills.length, billsExact: exact, billsStatement: statement,
    billsUnexplained: unexplained.length,
    countingUnexplained: countUnexplained,
    unexplained: unexplained.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20),
  };
}

/** Read-only summary of the last reconciliation, for the Accuracy card. */
export async function accuracySummary(env: Env) {
  const links = ((await env.DB.prepare(
    `SELECT l.bank_txn_id, l.method, l.bill, t.date, t.description FROM recon_links l LEFT JOIN transactions t ON t.id = l.bank_txn_id ORDER BY t.date DESC`
  ).all()).results ?? []) as any[];
  const pairs = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE kind = 'transfer'`).first()) as any;
  const unexplained = links.filter(l => l.method === "none");
  const cards = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE type = 'Credit Card'`).first()) as any;
  return {
    counting: countsBills((await loadSettings(env.DB)).countUnexplainedBills, cards?.n ?? 0),
    billsTotal: links.length,
    billsExplained: links.length - unexplained.length,
    unexplainedAmount: unexplained.reduce((s, l) => s + l.bill, 0),
    unexplained: unexplained.slice(0, 20).map(l => ({ id: l.bank_txn_id, date: String(l.date).slice(0, 10), description: l.description, amount: -l.bill })),
    transfersPaired: Math.floor((pairs?.n ?? 0) / 2),
  };
}

/** Donations are tracked apart from purchases: a pledge paid in instalments is maaser, not a purchase being paid off. */
export const MAASER_CATEGORIES = ["Charity", "Institutions"];

/** Installment plans still running: what is left to pay and what it commits per month. */
export async function getInstallments(env: Env) {
  const rows = ((await env.DB.prepare(
    `SELECT t.description, t.account_id, a.name AS account_name, t.installment_number AS n, t.installment_total AS total,
            t.amount, t.date, t.category
     FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id
     WHERE t.installment_total > 1 AND t.excluded = 0 AND t.amount < 0
     ORDER BY t.date DESC`
  ).all()).results ?? []) as any[];
  const plans = new Map<string, any>();
  for (const r of rows) {
    const key = `${r.account_id}|${r.description}|${r.total}`;
    if (!plans.has(key)) plans.set(key, { ...r }); // newest row first = latest installment paid
  }
  const out = [...plans.values()]
    .map(p => {
      const remaining = Math.max(0, p.total - p.n);
      return {
        description: p.description, account: p.account_name, paid: p.n, total: p.total, remaining,
        installment: -p.amount, remainingAmount: remaining * -p.amount, maaser: MAASER_CATEGORIES.includes(p.category),
        lastCharge: String(p.date).slice(0, 10), nextCharge: remaining > 0 ? addDays(p.date, 30) : null,
      };
    })
    .filter(p => p.remaining > 0)
    .sort((a, b) => b.remainingAmount - a.remainingAmount);
  const regular = out.filter(p => !p.maaser);
  const maaser = out.filter(p => p.maaser);
  // what was given each month recently (all donations, not only instalments)
  const given = ((await env.DB.prepare(
    `SELECT month, SUM(-amount) AS total FROM transactions WHERE excluded = 0 AND amount < 0 AND month >= ?1 AND category IN (${MAASER_CATEGORIES.map((_, i) => `?${i + 2}`).join(",")}) GROUP BY month ORDER BY month`
  ).bind(shiftMonth(cycleKey(), -6), ...MAASER_CATEGORIES).all()).results ?? []) as any[];
  const thisMonth = cycleKey();
  const past = given.filter(g => g.month < thisMonth);
  return {
    plans: regular,
    monthlyCommitment: regular.reduce((s, p) => s + p.installment, 0),
    totalRemaining: regular.reduce((s, p) => s + p.remainingAmount, 0),
    maaser: {
      plans: maaser,
      monthlyCommitment: maaser.reduce((s, p) => s + p.installment, 0),
      totalRemaining: maaser.reduce((s, p) => s + p.remainingAmount, 0),
      givenThisMonth: given.find(g => g.month === thisMonth)?.total ?? 0,
      monthlyAverage: past.length ? past.reduce((s, g) => s + g.total, 0) / past.length : 0,
    },
  };
}
