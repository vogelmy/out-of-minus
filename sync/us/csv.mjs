// US cards Plaid can't reach: download the activity as CSV, put it in sync/us/import, and run "npm run sync".
// The file name becomes the card's name: "Harbor Rewards.csv" -> Harbor Rewards.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sendPayload } from "../common.mjs";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "import");

export function parseCsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (const [i, c] of [...text.replace(/^\uFEFF/, "")].entries()) {
    if (c === '"') { if (quoted && text.replace(/^\uFEFF/, "")[i + 1] === '"') { cell += '"'; quoted = null; } else quoted = quoted === null ? true : !quoted; }
    else if (quoted) cell += c;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function csvPayload(text, name, rate) {
  const rows = parseCsv(text).map((r) => r.map((c) => c.trim()));
  const at = rows.findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /^(amount|debit)$/i.test(c)));
  if (at < 0) throw new Error(`${name}: no row with Date and Amount (or Debit and Credit) headings.`);
  const col = (re) => rows[at].findIndex((c) => re.test(c));
  const c = { date: Math.max(col(/^(transaction |trans\.? )?date$/i), -1), any: col(/date/i), text: col(/^(description|merchant|payee|name)$/i), amount: col(/^amount$/i), debit: col(/^debit$/i), credit: col(/^credit$/i) };
  const num = (s) => Number(String(s ?? "").replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1") || 0);
  const list = rows.slice(at + 1).map((r) => {
    const d = r[c.date >= 0 ? c.date : c.any] ?? "", us = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/), iso = d.match(/^\d{4}-\d{2}-\d{2}$/);
    return { date: us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : iso?.[0], text: (r[c.text] ?? "").replace(/\s+/g, " "), usd: c.amount >= 0 ? num(r[c.amount]) : num(r[c.credit]) - Math.abs(num(r[c.debit])) };
  }).filter((x) => x.date && x.usd);
  // some cards write purchases as positive and some as negative; a card has more purchases than payments
  if (c.amount >= 0 && list.filter((x) => x.usd > 0).length > list.length / 2) for (const x of list) x.usd = -x.usd;
  const id = `us-csv-${createHash("sha256").update(name.toLowerCase()).digest("hex").slice(0, 10)}`, seen = new Map();
  return {
    accounts: [{ id, name: `${name} (USD)`, institution: name, type: "Credit Card", balance: null }],
    transactions: list.map((x) => {
      const key = `${id}|${x.date}|${x.text}|${x.usd}`, n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return { id: `csv-${createHash("sha256").update(`${key}|${n}`).digest("hex").slice(0, 24)}`, account_id: id, date: x.date, description: x.text, amount: Math.round(x.usd * rate * 100) / 100, memo: `USD ${x.usd.toFixed(2)}`,
        ...(x.usd > 0 && /payment|autopay|thank you/i.test(x.text) ? { exclude_reason: "transfer" } : {}) };
    }),
  };
}

export async function importCsv(fx) {
  const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => /\.csv$/i.test(f)) : [], out = [];
  if (files.length && !fx.USD) throw new Error("No dollar rate yet, so the CSV files were left for next time.");
  for (const f of files) {
    const name = f.replace(/\.csv$/i, "");
    try {
      const p = csvPayload(readFileSync(join(DIR, f), "utf8"), name, fx.USD);
      await sendPayload({ ...p, fx }, { status: "ok", providers_ok: [name] });
      rmSync(join(DIR, f)); // it is on the dashboard now, and a readable copy should not stay here
      console.log(`${name}: ${p.transactions.length} transactions from the file. The file was deleted; you can download it again from the card's site.`);
    } catch (e) { console.log(e.message); out.push({ name, ok: false, error: "SYNC_FAILED" }); continue; }
    out.push({ name, ok: true });
  }
  const older = join(DIR, "done"), left = existsSync(older) ? readdirSync(older).length : 0;
  if (left) console.log(`${left} card files from earlier imports are still readable in ${older}. You can delete them.`);
  return out;
}
