// npm run sync: reads every saved login and sends the result to the dashboard.
//   npm run sync -- --only "Bank Leumi"   one login
//   npm run sync -- --days 90             how far back (365 the first time, then 45)
//   npm run sync -- --show                show the browser window, to see what a bank is asking
process.env.TZ = "Asia/Jerusalem"; // the library reads bank dates in the computer's own time zone, so make it Israel's
import { parseArgs } from "node:util";
import { ask, stop } from "../scripts/lib.mjs";
import { findBrowser } from "./browser.mjs";
import { openVault, rates, read, send, sendPayload, write } from "./common.mjs";
import { failureOf, nextState, toPayload } from "./transform.mjs";
import { syncUs } from "./us/plaid.mjs";
import { importCsv } from "./us/csv.mjs";

const { values: args } = parseArgs({ options: { only: { type: "string" }, days: { type: "string" }, show: { type: "boolean" } } });
await openVault();
let logins = read("logins.json", []);
if (args.only) logins = logins.filter((l) => l.name.toLowerCase() === args.only.toLowerCase());
if (args.only && !logins.length) stop(`There is no login called "${args.only}".`);

const state = read("state.json", {}), health = [], fx = await rates();
const report = (name, ok, error) => {
  state[name] = nextState(state[name], { ok, error });
  health.push({ provider: name, ok, fails: state[name].fails, error, paused: state[name].paused });
  write("state.json", state);
};

if (logins.length) {
  await send("/api/health-report", { providers: [] }); // find out now if the dashboard is off, before signing in anywhere
  const { createScraper } = await import("israeli-bank-scrapers");
  for (const l of logins) {
    if (state[l.name]?.paused) {
      console.log(`${l.name}: paused after a refused sign-in (${state[l.name].lastError}). Sign in on the bank's own site, then run "npm run bank" to save it again.`);
      health.push({ provider: l.name, ok: false, fails: state[l.name].fails, error: state[l.name].lastError, paused: true });
      continue;
    }
    const days = Number(args.days) > 0 ? Number(args.days) : state[l.name]?.lastOk ? 45 : 365;
    console.log(`${l.name}: reading the last ${days} days...`);
    let error = null;
    try {
      const scraper = createScraper({
        companyId: l.company, startDate: new Date(Date.now() - days * 86_400_000), combineInstallments: false, showBrowser: !!args.show,
        executablePath: findBrowser(), defaultTimeout: 90_000, timeout: 90_000,
      });
      const credentials = { ...l.credentials };
      if (l.company === "oneZero") credentials.otpCodeRetriever = () => ask(`${l.name}: the code from the text message: `);
      const result = await scraper.scrape(credentials);
      if (!result.success) { error = failureOf(result); console.log(`${l.name}: failed, ${error}. ${result.errorMessage ?? ""}`); }
      else {
        const p = toPayload({ company: l.company, name: l.name, result, fx });
        p.warnings.forEach((w) => console.log(w));
        await sendPayload({ ...p, fx }, { status: "ok", providers_ok: [l.name] });
        console.log(`${l.name}: ${p.accounts.length} accounts, ${p.transactions.length} transactions.`);
      }
    } catch (e) {
      error = /executable|browser was not found|Could not find Chrome/i.test(e.message) ? "NO_BROWSER" : "SYNC_FAILED";
      console.log(`${l.name}: ${error === "NO_BROWSER" ? "no Chrome or Edge was found. Install Chrome, or set CHROME_PATH." : e.message}`);
    }
    report(l.name, !error, error);
  }
}
if (!args.only) {
  for (const part of [syncUs, importCsv]) {
    try { for (const r of await part(fx)) report(r.name, r.ok, r.error ?? null); }
    catch (e) { console.log(e.message); }
  }
}
if (!health.length) stop('Nothing to sync yet. Run "npm run bank" for an Israeli bank or card, or "npm run us:link" for a US one.');
await send("/api/health-report", { providers: health });
const r = await send("/api/reconcile", {});
console.log(`\nDone. ${r.billsTotal - r.billsUnexplained} of ${r.billsTotal} card bills matched to card charges, ${r.transfersPaired} transfers between your own accounts left out.`);
process.exit(health.some((h) => !h.ok) ? 1 : 0);
