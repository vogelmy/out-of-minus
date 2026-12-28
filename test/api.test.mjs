import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";

const TOKEN = "test-ingest-token", PASS = "a long test passphrase";
let mf, demo, cookie, script;

async function start(vars = {}) {
  const m = new Miniflare(convertV4MiniflareOptions({
    modules: true, script, compatibilityDate: "2026-06-01", compatibilityFlags: ["nodejs_compat"], d1Databases: { DB: "test" },
    bindings: { SESSION_SECRET: "s".repeat(64), DASH_PASSWORD: PASS, INGEST_TOKEN: TOKEN, ...vars },
  }));
  const db = await m.getD1Database("DB");
  const sql = readFileSync("migrations/0001_init.sql", "utf8").replace(/--.*$/gm, "");
  for (const s of sql.split(";").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)) await db.prepare(s).run();
  return m;
}
const call = async (path, { method = "GET", body, headers = {}, m = mf, auth = true } = {}) => {
  const res = await m.dispatchFetch(`http://localhost${path}`, {
    method, redirect: "manual", headers: { "content-type": "application/json", ...(auth && cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
};
const ingest = (body, m = mf) => call("/api/ingest", { method: "POST", body, m, headers: { authorization: `Bearer ${TOKEN}` } });

const now = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date()) + "T00:00:00Z");
const ago = (n) => new Date(now.getTime() - n * 86400000).toISOString().slice(0, 10);
const today = ago(0), thisMonth = today.slice(0, 7);
const bank = { id: "bank-1111", name: "Bank", institution: "Test Bank", type: "Bank", balance: -5000 };
const card = { id: "card-2222", name: "Card", institution: "Test Card", type: "Credit Card", balance: null };
const tx = (id, amount, description, extra = {}) => ({ id, account_id: "bank-1111", date: today, amount, description, ...extra });

before(async () => {
  script = (await build({ entryPoints: ["src/index.ts"], bundle: true, format: "esm", write: false, external: ["node:*"], conditions: ["workerd", "worker"], logLevel: "error" })).outputFiles[0].text;
  mf = await start();
});
after(async () => { await mf?.dispose(); await demo?.dispose(); });

test("nothing is served without signing in, whatever headers are sent", async () => {
  const forged = { "cf-access-authenticated-user-email": "anyone@example.com", "x-forwarded-user": "anyone" };
  assert.equal((await call("/api/overview")).status, 401);
  assert.equal((await call("/api/overview", { headers: forged })).status, 401);
  assert.equal((await call("/", { headers: forged })).status, 401);
  assert.equal((await call("/api/ingest", { method: "POST", body: {} })).status, 401);
  assert.equal((await call("/api/overview", { headers: { cookie: `oom_session=9999999999.${"a".repeat(64)}` } })).status, 401);
});
test("the right passphrase signs in and the wrong one does not", async () => {
  assert.equal((await call("/login", { method: "POST", body: { password: "nope" } })).status, 401);
  const r = await call("/login", { method: "POST", body: { password: PASS } });
  assert.equal(r.status, 200);
  cookie = r.headers.get("set-cookie").split(";")[0];
  assert.ok(!r.headers.get("set-cookie").includes("Secure")); // plain http on your own computer
  assert.equal((await call("/api/overview")).status, 200);
});
test("changing the passphrase signs old devices out; too many wrong tries are stopped", async () => {
  const other = await start({ DASH_PASSWORD: "another one" });
  try {
    assert.equal((await call("/api/overview", { m: other })).status, 401);
    let last;
    for (let i = 0; i < 9; i++) last = await call("/login", { m: other, method: "POST", body: { password: "x" } });
    assert.equal(last.status, 429);
  } finally { await other.dispose(); }
});

test("an overdraft becomes a debt once, without counting twice", async () => {
  const r = await ingest({ accounts: [bank, card], transactions: [tx("t1", -100, "Corner shop"), tx("bad", "x", "broken")] });
  assert.deepEqual([r.status, r.data.transactions, r.data.skipped], [200, 1, 1]);
  const o = (await call("/api/overview")).data;
  assert.equal(o.totals.net, -5000);
  assert.equal(o.debts.length, 1);
  assert.equal(o.debts[0].kind, "overdraft");
});
test("sending the same data twice changes nothing, and your choices survive a sync", async () => {
  const rows = [tx("t2", -300, "Super Market 12", { category: "Food & Drink" }), tx("t3", -80, "Mystery Place")];
  await ingest({ accounts: [bank, card], transactions: rows });
  assert.equal((await call("/api/review", { method: "POST", body: { key: "Mystery Place", action: "category", value: "Kids" } })).status, 200);
  await call("/api/categories", { method: "POST", body: { action: "rename", from: "Food & Drink", to: "Groceries" } });
  await ingest({ accounts: [bank, card], transactions: [...rows, tx("t4", -20, "Mystery Place"), tx("t5", -50, "Super Market 12", { category: "Food & Drink" })] });
  const t = Object.fromEntries((await call("/api/transactions?limit=50")).data.transactions.map((x) => [x.id, x.category]));
  assert.deepEqual([t.t2, t.t3, t.t4, t.t5], ["Groceries", "Kids", "Kids", "Groceries"]);
});
test("a card bill on the bank is left out, but the same words on a card count", async () => {
  await ingest({ accounts: [bank, card], transactions: [
    tx("bill", -400, "ישראכרט"), tx("person", -60, "מכאל לוי"), tx("refund", 70, "ישראכרט"),
    { ...tx("gift", -30, "ישראכרט מתנה"), account_id: "card-2222" },
  ] });
  const rows = Object.fromEntries((await call("/api/transactions?limit=50&all=1")).data.transactions.map((x) => [x.id, x.excluded]));
  assert.deepEqual([rows.bill, rows.person, rows.refund, rows.gift], [1, 0, 0, 0]);
});
test("waiting rows are replaced and withdrawn rows removed", async () => {
  await ingest({ transactions: [{ ...tx("p1", -10, "Waiting"), account_id: "card-2222", pending: true }] });
  await ingest({ replace_pending: ["card-2222"], removed: ["t4"], transactions: [{ ...tx("p1-final", -11, "Waiting"), account_id: "card-2222" }] });
  const ids = (await call("/api/transactions?limit=50")).data.transactions.map((x) => x.id);
  assert.ok(!ids.includes("p1") && !ids.includes("t4") && ids.includes("p1-final"));
});
test("deleting a rule brings its rows back", async () => {
  const rule = (await call("/api/exclusions")).data.rules.find((r) => r.pattern === "ישראכרט");
  const r = await call(`/api/exclusions?id=${rule.id}`, { method: "DELETE" });
  assert.equal(r.data.restored, 1);
});
test("budgets report percent as 0 to 100", async () => {
  await call("/api/budget", { method: "POST", body: { category: "Groceries", monthly_limit: 700 } });
  const b = (await call("/api/overview")).data.budgets.find((x) => x.category === "Groceries");
  assert.deepEqual([b.spent, b.pct], [350, 50]);
});
test("debts can be added, checked, planned and deleted", async () => {
  assert.equal((await call("/api/debt", { method: "POST", body: { name: "Bad", balance: 1, rate: 7.5 } })).status, 400);
  const { data } = await call("/api/debt", { method: "POST", body: { name: "Car loan", balance: 12000, monthly_payment: 500, rate: 0.06 } });
  await call("/api/settings", { method: "POST", body: { overdraftRate: 0.12, plan: { extra: 1000 } } });
  const p = (await call("/api/payoff")).data;
  assert.ok(p.plan.debtFree);
  assert.equal(p.total, 17000);
  assert.equal(p.plan.order[0].name, "Overdraft: Bank");
  const more = (await call("/api/payoff?extra=3000")).data;
  assert.ok(more.plan.months < p.plan.months);
  assert.equal((await call(`/api/debt?id=${data.id}`, { method: "DELETE" })).status, 200);
});
test("changing the month start refiles every row, and back again", async () => {
  await ingest({ accounts: [bank], transactions: [{ ...tx("old", -5, "Old"), date: "2026-01-05" }] });
  await call("/api/settings", { method: "POST", body: { monthStartDay: 10 } });
  assert.equal((await call("/api/transactions?month=2025-12")).data.transactions[0].id, "old");
  await call("/api/settings", { method: "POST", body: { monthStartDay: 1 } });
  assert.equal((await call("/api/transactions?month=2026-01")).data.transactions[0].id, "old");
});
test("every screen's data loads", async () => {
  for (const p of ["overview", "simple", "family", "payoff", "trends", "save", "income", "review", "accuracy", "installments", "providers", "days", "duplicates", "one-thing",
    "cashflow", "fixed", "networth", "investments", "alerts", "plan", "savings", "categories", "events", "businesses", "members", "policies", "settings", "exclusions", "can-i-afford?amount=100"]) {
    const r = await call(`/api/${p}`);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data).slice(0, 200)}`);
  }
});
test("the demo shows everything and changes nothing", async () => {
  demo = await start({ DEMO: "1" });
  assert.equal((await call("/api/overview", { m: demo, auth: false })).status, 200);
  for (const [method, path] of [["POST", "/api/budget"], ["POST", "/api/debt"], ["POST", "/api/settings"], ["POST", "/api/review"], ["DELETE", "/api/debt?id=x"], ["POST", "/api/accuracy"], ["POST", "/api/ingest"]])
    assert.equal((await call(path, { m: demo, method, body: method === "POST" ? {} : undefined })).status, 403, path);
});
test("broken input is refused, not a crash", async () => {
  assert.equal((await call("/api/budget", { method: "POST", body: "{oops" })).status, 400);
  assert.equal((await call("/api/nothing-here")).status, 404);
});
test("the invented family holds together", async () => {
  const { demoSql } = await import("../demo/generate.mjs");
  const db = await demo.getD1Database("DB");
  for (const s of demoSql().split(/;\n|;$/).filter((x) => x.trim())) await db.prepare(s.replace(/\n/g, " ")).run();
  const get = async (p) => (await call(p, { m: demo, auth: false })).data;
  const [o, p, f, a] = [await get("/api/overview"), await get("/api/payoff"), await get("/api/family"), await get("/api/accuracy")];
  assert.equal(o.totals.bank, -6290);
  assert.equal(o.totals.debt, 79820);
  assert.equal(o.snapshots.at(-1).net, o.totals.net);
  assert.ok(p.plan.debtFree && p.interestSaved === null && p.baseline.stuck.length === 1);
  assert.ok(f.weekly);
  assert.equal(a.billsExplained, a.billsTotal);
});

test("another website can't change anything, and another address is not answered", async () => {
  const from = (origin) => call("/api/budget", { method: "POST", body: { category: "Test", monthly_limit: 1 }, headers: { origin } });
  assert.equal((await from("https://evil.example")).status, 403);
  assert.equal((await from("http://localhost:3000")).status, 403);
  assert.equal((await from("null")).status, 403);
  assert.equal((await from("http://localhost")).status, 200);
  const local = await start({ LOCAL: "1" });
  assert.equal((await local.dispatchFetch("http://evil.example/")).status, 403);
  assert.equal((await local.dispatchFetch("http://localhost/")).status, 401);
  await local.dispose();
});
test("online, a passphrase alone or a short one never signs in", async () => {
  const online = async (vars, password) => { const m = await start(vars); const r = await m.dispatchFetch("https://money.example/login", { method: "POST", body: JSON.stringify({ password }) }); await m.dispose(); return r.status; };
  assert.equal(await online({}, PASS), 403);
  assert.equal(await online({ TOTP_SECRET: "ABCDEFGHIJKLMNOP", DASH_PASSWORD: "short" }, "short"), 403);
  assert.equal(await online({ TOTP_SECRET: "ABCDEFGHIJKLMNOP" }, PASS), 401);
});
test("a change suggested on the Ask page needs the person's own click", async () => {
  const apply = (body, o = {}) => call("/api/chat/apply", { method: "POST", body, ...o });
  const good = { name: "set_budget", input: { category: "Ask test", monthly_limit: 50 } };
  assert.equal((await apply(good, { auth: false })).status, 401);
  assert.equal((await apply(good, { headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await apply({ name: "search_transactions", input: {} })).status, 400);
  assert.equal((await apply({ name: "set_budget", input: { category: "x", monthly_limit: -1 } })).status, 400);
  assert.equal((await apply(good)).status, 200);
});
test("on this computer the limit on wrong passphrases can't be dodged with a header", async () => {
  const m = await start({ LOCAL: "1" });
  let last;
  for (let i = 0; i < 9; i++) last = (await m.dispatchFetch("http://localhost/login", { method: "POST", headers: { "cf-connecting-ip": `10.0.0.${i}` }, body: JSON.stringify({ password: "no" }) })).status;
  assert.equal(last, 429);
  await m.dispose();
});
