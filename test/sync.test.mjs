import test from "node:test";
import assert from "node:assert/strict";
import { failureOf, nextState, toPayload } from "../sync/transform.mjs";
import { usPayload } from "../sync/us/plaid.mjs";
import { csvPayload } from "../sync/us/csv.mjs";

const txn = (o) => ({ type: "normal", status: "completed", date: "2026-01-14T22:00:00.000Z", processedDate: "2026-02-01T22:00:00.000Z", originalAmount: -50, originalCurrency: "ILS", chargedAmount: -50, description: " Cafe  One ", ...o });
const bank = (txns, extra = {}) => ({ company: "leumi", name: "My bank", fx: { USD: 3.5 }, result: { success: true, accounts: [{ accountNumber: "12-345-678901", balance: 100, txns, ...extra }] } });

test("Israel midnight stays on its own day, and the full account number stays home", () => {
  const p = toPayload(bank([txn()]));
  assert.equal(p.transactions[0].date, "2026-01-15");
  assert.equal(p.transactions[0].description, "Cafe One");
  assert.ok(!JSON.stringify(p).includes("345678901"));
  assert.equal(p.accounts[0].type, "Bank");
});
test("the same data gives the same ids; two identical charges are two", () => {
  const a = toPayload(bank([txn(), txn(), txn({ identifier: 7 })])), b = toPayload(bank([txn({ identifier: 7 }), txn(), txn()]));
  assert.equal(new Set(a.transactions.map((t) => t.id)).size, 3);
  assert.deepEqual(a.transactions.map((t) => t.id).sort(), b.transactions.map((t) => t.id).sort());
});
test("dollar accounts are converted, and skipped when there is no rate", () => {
  const usd = bank([txn({ chargedCurrency: "USD", chargedAmount: -10 })], { currency: "USD" });
  const p = toPayload(usd);
  assert.deepEqual([p.accounts[0].balance, p.transactions[0].amount], [350, -35]);
  const none = toPayload({ ...usd, fx: {} });
  assert.equal(none.transactions.length, 0);
  assert.equal(none.warnings.length, 1);
});
test("cards have no balance; waiting charges use the shop's amount", () => {
  const p = toPayload({ company: "visaCal", name: "Card", fx: {}, result: { accounts: [{ accountNumber: "1234", balance: NaN, txns: [txn({ status: "pending", chargedAmount: 0, originalAmount: -80 }), txn({ installments: { number: 2, total: 6 } })] }] } });
  assert.deepEqual([p.accounts[0].type, p.accounts[0].balance], ["Credit Card", null]);
  assert.deepEqual([p.transactions[0].amount, p.transactions[0].pending], [-80, true]);
  assert.deepEqual([p.transactions[1].installment_number, p.transactions[1].installment_total], [2, 6]);
});
test("a refused password pauses at two, a blocked account at one, a slow site never", () => {
  let s = nextState({}, { ok: false, error: "INVALID_PASSWORD" });
  assert.equal(s.paused, false);
  s = nextState(s, { ok: false, error: "INVALID_PASSWORD" });
  assert.equal(s.paused, true);
  assert.equal(nextState({}, { ok: false, error: "ACCOUNT_BLOCKED" }).paused, true);
  const unclear = failureOf({ success: false, errorType: "GENERAL_ERROR", errorMessage: "Login failed with UNKNOWN_ERROR error" });
  assert.equal(nextState(nextState({}, { ok: false, error: unclear }), { ok: false, error: unclear }).paused, true);
  assert.equal(failureOf({ errorType: "INVALID_PASSWORD", errorMessage: "Login failed with INVALID_PASSWORD error" }), "INVALID_PASSWORD");
  assert.equal(failureOf({ errorType: "TIMEOUT", errorMessage: "too slow" }), "TIMEOUT");
  let t = {}; for (let i = 0; i < 9; i++) t = nextState(t, { ok: false, error: "TIMEOUT" });
  assert.equal(t.paused, false);
});
test("Plaid: signs flip, card debt is negative, paying the card is not spending", () => {
  const p = usPayload({
    institution: "First Demo", rate: 3.5, removed: [{ transaction_id: "gone" }],
    accounts: [{ account_id: "aaaaaaaa", mask: "1", type: "credit", balances: { current: 100 } }, { account_id: "bbbbbbbb", mask: "2", type: "depository", balances: { current: 20 } }],
    added: [{ transaction_id: "x", account_id: "aaaaaaaa", date: "2026-01-02", name: "Shop", amount: 10 },
      { transaction_id: "y", account_id: "bbbbbbbb", date: "2026-01-02", name: "Card pay", amount: 50, personal_finance_category: { primary: "LOAN_PAYMENTS", detailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" } }],
  });
  assert.deepEqual(p.accounts.map((a) => a.balance), [-350, 70]);
  assert.deepEqual([p.transactions[0].amount, p.transactions[1].exclude_reason, p.removed[0]], [-35, "card_bill", "plaid-gone"]);
});
test("CSV: both sign styles and debit/credit columns read the same", () => {
  const rows = ["01/02/2026,\"Shop, \"\"Big\"\"\",10.00", "01/03/2026,Cafe,5.00", "01/04/2026,AUTOPAY PAYMENT,-15.00"];
  const plus = csvPayload(["Date,Description,Amount", ...rows].join("\r\n"), "Card", 2);
  const minus = csvPayload(["Transaction Date,Description,Amount", ...rows.map((r) => r.replace(/,(-?)(\d+\.\d+)$/, (_, s, n) => `,${s ? "" : "-"}${n}`))].join("\n"), "Card", 2);
  const split = csvPayload("Date,Description,Debit,Credit\n01/02/2026,Shop,10.00,\n01/04/2026,Payment,,15.00", "Card", 2);
  assert.deepEqual(plus.transactions.map((t) => t.amount), [-20, -10, 30]);
  assert.deepEqual(minus.transactions.map((t) => t.amount), [-20, -10, 30]);
  assert.deepEqual(split.transactions.map((t) => t.amount), [-20, 30]);
  assert.equal(plus.transactions[0].description, 'Shop, "Big"');
  assert.equal(plus.transactions[2].exclude_reason, "transfer");
});
