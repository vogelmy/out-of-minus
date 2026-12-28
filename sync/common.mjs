import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ask, readVars, stop } from "../scripts/lib.mjs";
import { SECRET_FILES, makeVault, readFile, writeFile } from "./vault.mjs";

export const DATA = join(dirname(fileURLToPath(import.meta.url)), "data");
const vault = makeVault(DATA, { ask });
/** Before the first read or write of a login or token. If it can't be opened, stop here, before any bank is contacted. */
export const openVault = (o) => vault.open(o).catch((e) => stop(e.message));
export const read = (name, fallback) => (SECRET_FILES.includes(name) ? vault.read(name, fallback) : readFile(DATA, name) ?? fallback);
export const write = (name, value) => (SECRET_FILES.includes(name) ? vault.write(name, value) : writeFile(DATA, name, value));

/** The bank library names companies in English; this is what people look for. */
export const COMPANIES = {
  hapoalim: "Bank Hapoalim · הפועלים", leumi: "Bank Leumi · לאומי", discount: "Discount · דיסקונט", mizrahi: "Mizrahi-Tefahot · מזרחי טפחות", mercantile: "Mercantile · מרכנתיל",
  beinleumi: "First International · הבינלאומי", otsarHahayal: "Otsar HaHayal · אוצר החייל", massad: "Massad · מסד", pagi: "Pagi · פאגי", yahav: "Yahav · יהב", union: "Union · איגוד", oneZero: "One Zero · וואן זירו",
  isracard: "Isracard · ישראכרט", amex: "American Express Israel · אמריקן אקספרס", visaCal: "Visa Cal · כאל", max: "Max · מקס", behatsdaa: "Behatsdaa · בהצדעה", beyahadBishvilha: "Beyahad Bishvilha · ביחד בשבילך",
};

const URL_ = (process.env.OOM_URL || "http://localhost:8787").replace(/\/$/, "");
export async function send(path, body) {
  const token = process.env.OOM_TOKEN || readVars().INGEST_TOKEN;
  if (!token) stop('First run "npm run setup".');
  let r;
  try { r = await fetch(URL_ + path, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); }
  catch { throw new Error(`The dashboard is not answering at ${URL_}. Start it with "npm start" in another window.`); }
  if (!r.ok) throw new Error(`The dashboard refused the data (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
/** Sends in parts. Only the last one counts as a finished sync. */
export async function sendPayload(p, meta) {
  const size = 400, rows = p.transactions ?? [], parts = Math.max(1, Math.ceil(rows.length / size));
  for (let i = 0; i < parts; i++) {
    await send("/api/ingest", {
      ...(i === 0 ? { accounts: p.accounts, removed: p.removed, replace_pending: p.replace_pending, fx: p.fx } : {}),
      transactions: rows.slice(i * size, (i + 1) * size), meta: i === parts - 1 ? meta : { status: "more" },
    });
  }
}

/** Bank of Israel rates, shekels per unit. The last good ones are kept for when it is down. */
export async function rates() {
  const out = read("fx.json", {});
  await Promise.all(["USD", "EUR", "GBP"].map(async (c) => {
    try {
      const j = await (await fetch(`https://boi.org.il/PublicApi/GetExchangeRate?key=${c}`, { signal: AbortSignal.timeout(15_000) })).json();
      const r = j.currentExchangeRate / (j.unit || 1);
      if (r > 1 && r < 12) out[c] = r;
    } catch { /* keep the last one */ }
  }));
  if (Object.keys(out).length) write("fx.json", out);
  return out;
}
