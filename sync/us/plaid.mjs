// US banks and cards through Plaid, with your own Plaid keys. Dollars become shekels at the Bank of Israel rate.
import { read, sendPayload, write } from "../common.mjs";

const CATEGORY = {
  FOOD_AND_DRINK: "Food & Drink", GENERAL_MERCHANDISE: "Department Stores", TRANSPORTATION: "Transport", GOVERNMENT_AND_NON_PROFIT: "Municipality & Gov", ENTERTAINMENT: "Leisure",
  MEDICAL: "Health", RENT_AND_UTILITIES: "Utilities", PERSONAL_CARE: "Personal Care", HOME_IMPROVEMENT: "Home & Furniture", TRAVEL: "Travel", TRANSFER_IN: "Transfers", TRANSFER_OUT: "Transfers", LOAN_PAYMENTS: "Loan & Mortgage", BANK_FEES: "Bank fees",
};
const TYPE = { credit: "Credit Card", loan: "Loan", investment: "Investment" };
const cents = (n) => Math.round(n * 100) / 100;

export async function plaid(path, body) {
  const keys = read("plaid.secret.json", null);
  if (!keys) throw new Error('Plaid keys are missing. Run "npm run us:link".');
  const r = await fetch(`https://${keys.env === "sandbox" ? "sandbox" : "production"}.plaid.com${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_id: keys.client_id, secret: keys.secret, ...body }), signal: AbortSignal.timeout(60_000),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error_message || `Plaid answered ${r.status}`), { code: j.error_code });
  return j;
}

/** Pure: one Plaid login -> what the dashboard takes. Plaid counts money out as positive; the dashboard as negative. */
export function usPayload({ institution, accounts, added, removed, rate }) {
  const idOf = (a) => `us-${institution.toLowerCase().replace(/[^a-z0-9]+/g, "")}-${a.mask || "0000"}-${a.account_id.slice(0, 6)}`;
  const byId = new Map(accounts.map((a) => [a.account_id, a]));
  return {
    accounts: accounts.map((a) => {
      const owed = a.type === "credit" || a.type === "loan", b = a.balances?.current;
      return { id: idOf(a), name: `${institution} ${a.mask ?? a.name ?? ""} (USD)`.trim(), institution, type: TYPE[a.type] ?? "Bank", balance: typeof b === "number" ? cents((owed ? -b : b) * rate) : null };
    }),
    transactions: added.filter((t) => byId.has(t.account_id)).map((t) => {
      const a = byId.get(t.account_id), c = t.personal_finance_category ?? {}, usd = -t.amount;
      const paysCard = c.detailed === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";
      return {
        id: `plaid-${t.transaction_id}`, account_id: idOf(a), date: t.date, description: t.merchant_name || t.name, amount: cents(usd * rate), category: CATEGORY[c.primary] ?? null, memo: `USD ${usd.toFixed(2)}`, pending: !!t.pending,
        ...(paysCard ? { exclude_reason: a.type === "credit" ? "transfer" : "card_bill" } : {}),
      };
    }),
    removed: removed.map((t) => `plaid-${t.transaction_id}`),
  };
}

export async function syncUs(fx) {
  const items = read("us-items.secret.json", []), out = [];
  if (items.length && !fx.USD) throw new Error("No dollar rate yet, so the US accounts were skipped.");
  for (const it of items) {
    try {
      const { accounts } = await plaid("/accounts/get", { access_token: it.access_token });
      let cursor = it.cursor || undefined, more = true;
      const added = new Map(), removed = new Map();
      while (more) {
        const s = await plaid("/transactions/sync", { access_token: it.access_token, cursor, count: 500 });
        for (const t of [...s.added, ...s.modified]) { added.set(t.transaction_id, t); removed.delete(t.transaction_id); }
        for (const t of s.removed) { removed.set(t.transaction_id, t); added.delete(t.transaction_id); }
        cursor = s.next_cursor; more = s.has_more;
      }
      await sendPayload({ ...usPayload({ institution: it.institution, accounts, added: [...added.values()], removed: [...removed.values()], rate: fx.USD }), fx }, { status: "ok", providers_ok: [it.institution] });
      // remembered only after the dashboard has it, so nothing is skipped if this stops halfway
      it.cursor = cursor;
      write("us-items.secret.json", items);
      console.log(`${it.institution}: ${accounts.length} accounts, ${added.size} new transactions.`);
      out.push({ name: it.institution, ok: true });
    } catch (e) {
      console.log(`${it.institution}: ${e.message}${e.code === "ITEM_LOGIN_REQUIRED" ? ' Run "npm run us:link" and link it again.' : ""}`);
      out.push({ name: it.institution, ok: false, error: e.code ?? "SYNC_FAILED" });
    }
  }
  return out;
}
