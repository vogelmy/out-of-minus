/** Routes. Everything except sign-in and the two sync endpoints is behind the sign-in; the demo refuses every write. */
import { checkPurchase, findDuplicates, getDayPattern, getOneThing } from "./advice";
import { checkPassphrase, clearCookie, hasIngestToken, isSignedIn, loginHtml, mintCookie } from "./auth";
import { ruleMatches } from "./categories";
import { applyChange, chat } from "./chat";
import { cycleKey } from "./cycle";
import { getPayoff } from "./debts";
import type { Env } from "./env";
import { handleExtra } from "./extra";
import { getFamily } from "./family";
import { healthReport, ingest, type IngestPayload } from "./ingest";
import { applyReviewAnswer, getReviewQueue, getSaveIdeas, getTrends } from "./insights";
import { getIncome, getOverview, getSimple } from "./queries";
import { accuracySummary, getInstallments, reconcile } from "./reconcile";
import { loadSettings, saveSettings } from "./settings";
import { verifyTotp } from "./totp";

// The page may only run its own code and may only talk to this app, so a bad script that got in could not send your figures away.
const csp = (script = "") => `default-src 'self'; script-src 'self'${script}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
const SECURITY = { "content-security-policy": csp(), "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "permissions-policy": "camera=(), microphone=(), geolocation=()", "strict-transport-security": "max-age=31536000" };
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SECURITY, ...headers } });

/* ---- sign-in, with a limit on wrong tries ---- */
const WINDOW = 900, MAX_TRIES = 8;

async function login(req: Request, env: Env, https: boolean): Promise<Response> {
  // on the internet a passphrase alone is not enough, so the app refuses to open without the second step
  if (https && (!env.TOTP_SECRET || (env.DASH_PASSWORD ?? "").length < 12)) return json({ ok: false, error: "To use this online, set TOTP_SECRET and a passphrase of 12 letters or more. See docs/put-it-online.md." }, 403);
  // Cloudflare sets this header itself; on your own computer anyone could type it to get more tries
  const ip = env.LOCAL === "1" ? "local" : req.headers.get("cf-connecting-ip") ?? "local";
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(`DELETE FROM login_attempts WHERE ts < ?1`).bind(now - WINDOW).run();
  const tries = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?1`).bind(ip).first()) as any;
  if ((tries?.n ?? 0) >= MAX_TRIES) return json({ ok: false, error: "Too many attempts. Try again in 15 minutes." }, 429);
  // counted before checking, so a burst of parallel guesses cannot slip through
  await env.DB.prepare(`INSERT INTO login_attempts (ip, ts) VALUES (?1, ?2)`).bind(ip, now).run();
  const { password, code } = (await req.json()) as { password?: string; code?: string };
  const [pass, second] = await Promise.all([checkPassphrase(String(password ?? ""), env), env.TOTP_SECRET ? verifyTotp(String(code ?? ""), env.TOTP_SECRET) : true]);
  if (!pass || !second) return json({ ok: false, error: "Incorrect details" }, 401);
  await env.DB.prepare(`DELETE FROM login_attempts WHERE ip = ?1`).bind(ip).run();
  return json({ ok: true }, 200, { "set-cookie": await mintCookie(env, https) });
}

/* ---- small handlers ---- */
async function transactions(env: Env, q: URLSearchParams) {
  const where: string[] = [], binds: unknown[] = [];
  const add = (sql: string, v: unknown) => { binds.push(v); where.push(sql.replace("?", `?${binds.length}`)); };
  if (q.get("all") !== "1") where.push("t.excluded = 0");
  if (q.get("month")) add("t.month = ?", q.get("month"));
  if (q.get("category")) add("t.category = ?", q.get("category"));
  if (q.get("q")) add("t.description LIKE ?", `%${q.get("q")}%`);
  if (q.get("member")) add("COALESCE((SELECT member_id FROM txn_member WHERE txn_id = t.id), (SELECT member_id FROM account_member WHERE account_id = t.account_id)) = ?", Number(q.get("member")));
  binds.push(Math.min(Math.max(1, Number(q.get("limit")) || 100), 1000));
  const rows = await env.DB.prepare(
    `SELECT t.id, t.date, t.description, t.amount, t.category, t.account_id, t.pending, t.excluded, t.exclude_reason, t.kind, t.installment_number, t.installment_total, a.name AS account_name
     FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY t.date DESC, t.id LIMIT ?${binds.length}`
  ).bind(...binds).all();
  return { transactions: rows.results ?? [] };
}

async function saveDebt(env: Env, d: any) {
  const name = String(d?.name ?? "").trim();
  const n = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  if (!name) return json({ error: "Give the debt a name" }, 400);
  if (String(d.id ?? "").startsWith("overdraft:")) return json({ error: "The overdraft is read from your bank balance" }, 400);
  const rate = n(d.rate);
  if (rate !== null && (rate < 0 || rate > 1)) return json({ error: "The rate must be between 0% and 100%" }, 400);
  if ((n(d.balance) ?? 0) < 0 || (n(d.monthly_payment) ?? 0) < 0) return json({ error: "Amounts can't be negative" }, 400);
  const id = d.id || crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO debts (id, lender, name, kind, balance, monthly_payment, payments_left, rate, note, account_id, sort_order, updated_at)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
     ON CONFLICT(id) DO UPDATE SET lender = excluded.lender, name = excluded.name, kind = excluded.kind, balance = excluded.balance, monthly_payment = excluded.monthly_payment,
       payments_left = excluded.payments_left, rate = excluded.rate, note = excluded.note, account_id = excluded.account_id, updated_at = excluded.updated_at`
  ).bind(id, d.lender || null, name, d.kind || "loan", n(d.balance) ?? 0, n(d.monthly_payment) ?? 0, n(d.payments_left), rate, d.note || null, d.account_id || null, 0, new Date().toISOString()).run();
  return json({ ok: true, id });
}

/** "This is not spending" rules. Deleting one brings back the rows only it was hiding. */
async function exclusions(req: Request, env: Env, url: URL) {
  const rules = async () => ((await env.DB.prepare(`SELECT id, pattern, reason, whole_word FROM exclusion_rules WHERE active = 1 ORDER BY id`).all()).results ?? []) as any[];
  if (req.method === "GET") return json({ rules: await rules() });
  if (req.method !== "DELETE") return json({ error: "not allowed" }, 405);
  const id = Number(url.searchParams.get("id"));
  const rule = (await rules()).find((r) => r.id === id);
  if (!rule) return json({ error: "no such rule" }, 404);
  await env.DB.prepare(`DELETE FROM exclusion_rules WHERE id = ?1`).bind(id).run();
  const left = (await rules()).filter((r) => r.reason === rule.reason);
  const hidden = ((await env.DB.prepare(`SELECT id, description FROM transactions WHERE excluded = 1 AND exclude_reason = ?1`).bind(rule.reason).all()).results ?? []) as any[];
  const back = hidden.filter((t) => ruleMatches(t.description, rule.pattern, rule.whole_word === 1) && !left.some((r) => ruleMatches(t.description, r.pattern, r.whole_word === 1)));
  const stmts = back.map((t) => env.DB.prepare(`UPDATE transactions SET excluded = 0, exclude_reason = NULL WHERE id = ?1`).bind(t.id));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return json({ ok: true, restored: back.length });
}

/* ---- routing ---- */
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname, q = url.searchParams, demo = env.DEMO === "1", method = req.method;
    try {
      // On your own computer only its own address is answered, so a website can't pretend to be the app.
      if (env.LOCAL === "1" && !["localhost", "127.0.0.1"].includes(url.hostname)) return json({ error: "not allowed" }, 403);
      // Changes are only taken from the app's own pages. The sync scripts send no Origin.
      const origin = req.headers.get("origin");
      if (method !== "GET" && method !== "HEAD" && origin && origin !== url.origin) return json({ error: "not allowed" }, 403);
      const settings = await loadSettings(env.DB);
      if (demo && method !== "GET" && path !== "/api/chat") return json({ error: "The demo is read-only. Run your own copy to make changes." }, 403);

      // the sync scripts: their own token, no sign-in
      if (method === "POST" && ["/api/ingest", "/api/health-report", "/api/reconcile"].includes(path)) {
        if (!(await hasIngestToken(req, env.INGEST_TOKEN))) return json({ error: "unauthorized" }, 401);
        if (path === "/api/reconcile") return json(await reconcile(env));
        const body = await req.json();
        return json(path === "/api/ingest" ? await ingest(env, settings, body as IngestPayload) : await healthReport(env, body as any));
      }
      if (path === "/login" && method === "POST") return await login(req, env, url.protocol === "https:");

      if (!demo && !(await isSignedIn(req, env))) {
        if (path.startsWith("/api/")) return json({ error: "unauthorized" }, 401);
        const nonce = crypto.randomUUID();
        return new Response(loginHtml(settings.language, !!env.TOTP_SECRET).replace("<script>", `<script nonce="${nonce}">`), { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SECURITY, "content-security-policy": csp(` 'nonce-${nonce}'`) } });
      }
      if (path === "/logout") return new Response(null, { status: 302, headers: { location: "/", "set-cookie": clearCookie } });

      const month = /^\d{4}-\d{2}$/.test(q.get("month") ?? "") ? q.get("month")! : cycleKey();
      switch (`${method} ${path}`) {
        case "GET /api/settings": return json({ ...settings, demo, chat: !!env.ANTHROPIC_API_KEY });
        case "POST /api/settings": {
          const saved = await saveSettings(env.DB, (await req.json()) as Record<string, unknown>);
          // whether unexplained card bills count is applied by the reconciliation step
          if (saved.countUnexplainedBills !== settings.countUnexplainedBills) await reconcile(env);
          return json(saved);
        }
        case "GET /api/overview": return json({ ...(await getOverview(env, month, settings)), demo });
        case "GET /api/simple": return json(await getSimple(env, settings));
        case "GET /api/family": return json(await getFamily(env, settings));
        case "GET /api/payoff": {
          const extra = q.get("extra"), strategy = q.get("strategy");
          return json(await getPayoff(env.DB, settings, {
            extra: extra !== null && Number.isFinite(Number(extra)) ? Math.max(0, Number(extra)) : undefined,
            strategy: strategy === "avalanche" || strategy === "snowball" ? strategy : undefined,
          }));
        }
        case "POST /api/debt": return await saveDebt(env, await req.json());
        case "DELETE /api/debt": await env.DB.prepare(`DELETE FROM debts WHERE id = ?1`).bind(q.get("id") ?? "").run(); return json({ ok: true });
        case "GET /api/transactions": return json(await transactions(env, q));
        case "POST /api/budget": {
          const b = (await req.json()) as { category?: string; monthly_limit?: number };
          const limit = Number(b.monthly_limit);
          if (!b.category?.trim() || !(limit >= 0)) return json({ error: "category and limit required" }, 400);
          await env.DB.prepare(`INSERT INTO budgets (category, monthly_limit) VALUES (?1, ?2) ON CONFLICT(category) DO UPDATE SET monthly_limit = excluded.monthly_limit`).bind(b.category.trim(), limit).run();
          return json({ ok: true });
        }
        case "DELETE /api/budget": await env.DB.prepare(`DELETE FROM budgets WHERE category = ?1`).bind(q.get("category") ?? "").run(); return json({ ok: true });
        case "GET /api/can-i-afford": {
          const amount = Number(q.get("amount"));
          return amount > 0 ? json(await checkPurchase(env, amount, q.get("category") || undefined)) : json({ error: "amount required" }, 400);
        }
        case "GET /api/days": return json(await getDayPattern(env, month));
        case "GET /api/duplicates": return json(await findDuplicates(env));
        case "GET /api/one-thing": return json(await getOneThing(env, month));
        case "GET /api/trends": return json(await getTrends(env, month));
        case "GET /api/save": return json(await getSaveIdeas(env, month));
        case "GET /api/income": return json(await getIncome(env, month));
        case "GET /api/review": return json(await getReviewQueue(env));
        case "POST /api/review": {
          const r = await applyReviewAnswer(env, (await req.json()) as any);
          return json(r.ok ? r : { error: r.message }, r.ok ? 200 : 400);
        }
        case "GET /api/accuracy": return json(await accuracySummary(env));
        case "POST /api/accuracy": return json(await reconcile(env));
        case "GET /api/installments": return json(await getInstallments(env));
        case "GET /api/providers":
          return json(((await env.DB.prepare(`SELECT provider, last_ok, last_fail, fails, last_error, paused FROM provider_health ORDER BY provider`).all()).results ?? []).map((r: any) => ({ ...r, name: r.provider, paused: !!r.paused })));
        case "POST /api/chat/apply": { // the person pressed the button under a suggested change
          const b = (await req.json()) as { name?: string; input?: Record<string, unknown> };
          const r = await applyChange(env, settings, b);
          return json(r.data, r.status);
        }
        case "POST /api/chat": { const r = await chat(env, settings, (await req.json()) as any, demo); return json(r.data, r.status); }
      }
      if (path === "/api/exclusions") return await exclusions(req, env, url);
      const extra = await handleExtra(req, env, url, settings);
      if (extra) return extra;
      if (path.startsWith("/api/")) return json({ error: "not found" }, 404);
      if (env.ASSETS && method === "GET") {
        const file = await env.ASSETS.fetch(req);
        const res = new Response(file.body, file);
        for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
        return res;
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      console.error(e);
      if (e instanceof SyntaxError) return json({ error: "bad request" }, 400);
      return json({ error: "Something went wrong. The details are in the terminal where the app runs." }, 500);
    }
  },
};
