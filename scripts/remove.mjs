// npm run remove: disconnects US banks and deletes every login, key and transaction from this computer.
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DATA, read, vault } from "../sync/common.mjs";
import { plaid } from "../sync/us/plaid.mjs";
import { openData } from "./data.mjs";
import { ROOT, VARS, ask, stop } from "./lib.mjs";

const data = openData(vault);
if (data.running()) stop("Close Out of Minus first (Ctrl+C in its window), then run this again.");
try { data.clearCrash(); } catch (e) { stop(e.message); }
console.log(`
This deletes from this computer, for good:
  - the saved bank logins and keys
  - all transactions, debts, budgets and settings
  - downloaded card files in sync/us/import
Backups you made with "npm run backup" stay. Nothing at your banks is changed.
`);
if ((await ask('Type "delete" to go on: ')) !== "delete") { console.log("Nothing was deleted."); process.exit(0); }
let items = [];
if (existsSync(DATA)) {
  try { await vault.open(); items = read("us-items.secret.json", []); } catch (e) { console.log(`${e.message}\nDeleting it anyway.`); }
}
for (const it of items) {
  try { await plaid("/item/remove", { access_token: it.access_token }); console.log(`${it.institution}: disconnected at Plaid.`); }
  catch (e) { console.log(`${it.institution}: could not be disconnected (${e.message}). Do it at https://my.plaid.com`); }
}
vault.forget();
for (const p of [DATA, join(ROOT, ".wrangler"), join(ROOT, "sync", "us", "import"), VARS]) rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const kept = existsSync(join(ROOT, "backups")) ? readdirSync(join(ROOT, "backups")).length : 0;
console.log(`\nDone. You can delete this folder now.${kept ? ` Your ${kept} backup files are in "backups"; move them first if you want them.` : ""}`);
process.exit(0);
