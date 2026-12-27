// Bank library results -> the shape /api/ingest takes. Pure functions, no network, no files.
import { createHash } from "node:crypto";

export const CARD_COMPANIES = new Set(["isracard", "amex", "visaCal", "max", "behatsdaa", "beyahadBishvilha"]);
const CURRENCY = { "₪": "ILS", NIS: "ILS", 'ש"ח': "ILS", ILS: "ILS", $: "USD", "€": "EUR", "£": "GBP" };
const code = (c) => CURRENCY[c] ?? c ?? "ILS";
const cents = (n) => Math.round(n * 100) / 100;
const israel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });
export const israelDay = (d) => israel.format(new Date(d));

/** name: what you called this login. fx: shekels per unit, such as { USD: 3.4 }. */
export function toPayload({ company, name, result, fx = {} }) {
  const accounts = [], transactions = [], warnings = new Set();
  const toIls = (amount, currency) => {
    const c = code(currency);
    if (c === "ILS") return cents(amount);
    if (fx[c] > 0) return cents(amount * fx[c]);
    warnings.add(`${name}: no exchange rate for ${c}, so its rows were left out`);
    return null;
  };
  for (const a of result.accounts ?? []) {
    const number = String(a.accountNumber ?? "").trim();
    const isCard = CARD_COMPANIES.has(company);
    const currency = code(a.currency);
    // the end of the number is enough to tell accounts apart, and the full one stays off the dashboard
    const id = `${company}-${createHash("sha256").update(`${company}|${number}`).digest("hex").slice(0, 8)}-${number.replace(/\D/g, "").slice(-4) || "0000"}`;
    accounts.push({
      id, name: `${name} ${number.replace(/\D/g, "").slice(-4)}${currency !== "ILS" ? ` (${currency})` : ""}`.trim(), institution: name, type: isCard ? "Credit Card" : "Bank",
      balance: !isCard && Number.isFinite(a.balance) ? toIls(a.balance, currency) : null,
    });
    const seen = new Map();
    for (const t of a.txns ?? []) {
      const pending = t.status === "pending";
      // a waiting card charge often has no final amount yet, only what the shop asked for
      const useOriginal = pending && !t.chargedAmount && Number.isFinite(t.originalAmount);
      const amount = useOriginal ? t.originalAmount : t.chargedAmount;
      const from = useOriginal ? t.originalCurrency : (t.chargedCurrency ?? currency);
      if (!Number.isFinite(amount) || !amount || Number.isNaN(Date.parse(t.date))) continue;
      const ils = toIls(amount, from);
      if (ils === null) continue;
      const day = israelDay(t.date);
      const part = t.installments?.number ?? "";
      const key = [id, pending ? "waiting" : "", t.identifier || t.description, day, amount, part].join("|");
      const n = (seen.get(key) ?? 0) + 1; // two identical coffees on one day are two coffees
      seen.set(key, n);
      const original = code(t.originalCurrency);
      transactions.push({
        id: `il-${createHash("sha256").update(`${key}|${n}`).digest("hex").slice(0, 24)}`, account_id: id, date: day,
        description: String(t.description ?? "").replace(/\s+/g, " ").trim(), amount: ils, category: t.category || null,
        memo: [t.memo, original !== "ILS" && Number.isFinite(t.originalAmount) ? `${original} ${t.originalAmount}` : ""].filter(Boolean).join(" · ") || null,
        pending, installment_number: t.installments?.number ?? null, installment_total: t.installments?.total ?? null,
      });
    }
  }
  return { accounts, transactions, replace_pending: accounts.map((a) => a.id), warnings: [...warnings] };
}

/** Some banks answer a wrong password with a page the library doesn't recognise. It then says only
 *  "Login failed with UNKNOWN_ERROR", so a sign-in that ends that way is counted as refused, to be safe. */
export const failureOf = (result) => /^Login failed with/.test(result.errorMessage ?? "") && result.errorType !== "INVALID_PASSWORD" ? "LOGIN_FAILED" : result.errorType ?? "GENERIC";

/** Wrong passwords can lock a bank account, so a login that is refused twice waits for you. */
export function nextState(prev = {}, { ok, error }) {
  if (ok) return { fails: 0, credentialFails: 0, paused: false, lastOk: new Date().toISOString(), lastError: null };
  const refused = ["INVALID_PASSWORD", "LOGIN_FAILED", "CHANGE_PASSWORD", "ACCOUNT_BLOCKED"].includes(error);
  const credentialFails = (prev.credentialFails ?? 0) + (refused ? 1 : 0);
  return { ...prev, fails: (prev.fails ?? 0) + 1, credentialFails, paused: error === "ACCOUNT_BLOCKED" || credentialFails >= 2, lastError: error };
}
