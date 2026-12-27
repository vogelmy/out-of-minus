/**
 * POST /api/ingest: the one door new bank data comes through. Safe to send the same data twice.
 *
 * What the household decided is never undone by a sync: on a row that already exists, the bank's facts are refreshed
 * (amount, date, text) but its category and whether it counts are left alone.
 */
import { cycleKey, dayOf, today } from "./cycle";
import { normaliseCategory, ruleMatches } from "./categories";
import { getPosition } from "./debts";
import type { Env } from "./env";
import type { Settings } from "./settings";

export interface IngestPayload {
  accounts?: { id: string; name?: string; institution?: string; type?: string; balance?: number | null }[];
  transactions?: {
    id: string; account_id: string; date: string; description?: string; amount: number; category?: string | null; memo?: string | null;
    pending?: boolean; installment_number?: number | null; installment_total?: number | null;
    /** set when the source itself says this is money moving: paying a card, or a transfer between own accounts */
    exclude_reason?: "card_bill" | "transfer";
  }[];
  /** ids the bank withdrew (Plaid does this) */
  removed?: string[];
  /** accounts whose waiting rows are being re-sent in full, so the old ones can go */
  replace_pending?: string[];
  /** shekels per unit, such as { USD: 3.4 } */
  fx?: Record<string, number>;
  meta?: { status?: "ok" | "partial" | "error" | "more"; providers_ok?: string[]; providers_failed?: string[]; error?: string };
}

export async function ingest(env: Env, settings: Settings, payload: IngestPayload) {
  const db = env.DB;
  const now = new Date().toISOString();
  const rows = async (sql: string) => ((await db.prepare(sql).all()).results ?? []) as any[];
  const [exclusions, categoryRules, renames, known] = await Promise.all([
    rows(`SELECT pattern, reason, whole_word FROM exclusion_rules WHERE active = 1`),
    rows(`SELECT pattern, category FROM category_rules ORDER BY id DESC`),
    rows(`SELECT from_name, to_name FROM category_renames`),
    rows(`SELECT id, type FROM accounts`),
  ]);
  const accounts = (payload.accounts ?? []).filter((a) => a?.id);
  const type = new Map<string, string | null>(known.map((a) => [a.id, a.type]));
  for (const a of accounts) type.set(a.id, a.type ?? null);
  const renamed = new Map(renames.map((r) => [r.from_name, r.to_name]));

  const excludeReason = (description: string, amount: number, account: string): string | null => {
    for (const r of exclusions) {
      // a card bill can only be money leaving a bank account; the same words on a card are a real purchase
      if (r.reason === "card_bill" && (type.get(account) !== "Bank" || amount >= 0)) continue;
      if (ruleMatches(description, r.pattern, r.whole_word === 1)) return r.reason ?? "rule";
    }
    return null;
  };
  const categorise = (description: string, bank?: string | null): string => {
    const rule = categoryRules.find((r) => ruleMatches(description, r.pattern, false));
    if (rule) return rule.category;
    const c = normaliseCategory(bank);
    return renamed.get(c) ?? c;
  };

  const stmts: D1PreparedStatement[] = [];
  for (const id of payload.replace_pending ?? []) stmts.push(db.prepare(`DELETE FROM transactions WHERE account_id = ?1 AND pending = 1`).bind(String(id)));
  for (const id of payload.removed ?? []) stmts.push(db.prepare(`DELETE FROM transactions WHERE id = ?1`).bind(String(id)));

  for (const a of accounts) {
    const has = typeof a.balance === "number" && Number.isFinite(a.balance);
    stmts.push(db.prepare(
      `INSERT INTO accounts (id, name, institution, type, balance, has_balance, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, institution = excluded.institution, type = excluded.type,
         -- a sync that could not read the balance keeps the last one it did read
         balance = CASE WHEN excluded.has_balance = 1 THEN excluded.balance ELSE accounts.balance END,
         has_balance = MAX(excluded.has_balance, accounts.has_balance), updated_at = excluded.updated_at`
    ).bind(a.id, a.name ?? a.id, a.institution ?? null, a.type ?? null, has ? a.balance : null, has ? 1 : 0, now));
  }

  let saved = 0, skipped = 0;
  for (const t of payload.transactions ?? []) {
    const amount = Number(t?.amount);
    if (!t?.id || !t.account_id || !t.date || t.amount == null || !Number.isFinite(amount) || Number.isNaN(Date.parse(t.date))) { skipped++; continue; }
    saved++;
    const date = dayOf(t.date);
    const description = String(t.description ?? "").trim();
    const said = t.exclude_reason === "card_bill" || t.exclude_reason === "transfer" ? t.exclude_reason : null;
    const reason = said ?? excludeReason(description, amount, t.account_id);
    stmts.push(db.prepare(
      `INSERT INTO transactions (id, account_id, date, month, description, amount, category, memo, pending, installment_number, installment_total, excluded, exclude_reason, created_at)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)
       ON CONFLICT(id) DO UPDATE SET account_id = excluded.account_id, date = excluded.date, month = excluded.month,
         description = excluded.description, amount = excluded.amount, memo = excluded.memo, pending = excluded.pending,
         installment_number = excluded.installment_number, installment_total = excluded.installment_total,
         category = CASE WHEN transactions.category IS NULL OR transactions.category = 'Uncategorized' THEN excluded.category ELSE transactions.category END`
    ).bind(String(t.id), t.account_id, date, cycleKey(date), description, amount, categorise(description, t.category), t.memo ?? null,
      t.pending ? 1 : 0, t.installment_number ?? null, t.installment_total ?? null, reason ? 1 : 0, reason, now));
  }

  for (const [currency, rate] of Object.entries(payload.fx ?? {})) {
    if (/^[A-Z]{3}$/.test(currency) && rate > 0 && Number.isFinite(rate)) {
      stmts.push(db.prepare(`INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(`fx_${currency}`, String(rate)));
    }
  }

  const meta = payload.meta ?? {};
  // "more" = this is one part of a longer upload, so it is not a finished sync yet
  if (meta.status !== "more") {
    stmts.push(db.prepare(
      `INSERT INTO sync_log (finished_at, status, accounts_count, txn_count, providers_ok, providers_failed, error)
       VALUES (?1, ?2, (SELECT COUNT(*) FROM accounts), ?3, ?4, ?5, ?6)`
    ).bind(now, meta.status ?? "ok", saved, (meta.providers_ok ?? []).join(","), (meta.providers_failed ?? []).join(","), meta.error ?? null));
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));

  // one snapshot a day shows whether the hole is getting smaller
  const p = await getPosition(db, settings);
  await db.prepare(
    `INSERT INTO snapshots (date, bank_total, debt_total, net) VALUES (?1,?2,?3,?4)
     ON CONFLICT(date) DO UPDATE SET bank_total = excluded.bank_total, debt_total = excluded.debt_total, net = excluded.net`
  ).bind(today(), p.bank, p.debt, p.net).run();
  return { ok: true, accounts: accounts.length, transactions: saved, skipped };
}

/** POST /api/health-report: one row per bank login, so the home page can show which one stopped working. */
export async function healthReport(env: Env, body: { providers?: { provider: string; ok: boolean; fails?: number; error?: string | null; paused?: boolean }[] }) {
  const now = new Date().toISOString();
  for (const p of (body.providers ?? []).slice(0, 40)) {
    const name = String(p.provider ?? "").slice(0, 80);
    if (!name) continue;
    await env.DB.prepare(
      `INSERT INTO provider_health (provider, last_ok, last_fail, fails, last_error, paused, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7)
       ON CONFLICT(provider) DO UPDATE SET last_ok = COALESCE(excluded.last_ok, provider_health.last_ok),
         last_fail = COALESCE(excluded.last_fail, provider_health.last_fail), fails = excluded.fails, last_error = excluded.last_error,
         paused = excluded.paused, updated_at = excluded.updated_at`
    ).bind(name, p.ok ? now : null, p.ok ? null : now, Math.max(0, Math.floor(Number(p.fails) || 0)), p.error ? String(p.error).slice(0, 120) : null, p.paused ? 1 : 0, now).run();
  }
  return { ok: true };
}
