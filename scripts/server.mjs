// Runs the app on this computer only. It uses Miniflare directly instead of "wrangler dev", because wrangler dev also opens
// developer pages next to the app (a database browser and a debugger) that never ask for your passphrase.
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { ROOT } from "./lib.mjs";

const DB_ID = "00000000-0000-0000-0000-000000000000"; // the same as in wrangler.jsonc, so data from version 1.0 is found
const DIST = join(ROOT, "web", "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".png": "image/png" };

function file(req) {
  let path;
  try { path = decodeURIComponent(new URL(req.url).pathname); } catch { return new Response("bad request", { status: 400 }); }
  const wanted = normalize(join(DIST, path)), inside = wanted.startsWith(DIST + sep);
  const f = inside && extname(wanted) && existsSync(wanted) ? wanted : null;
  if (!f && extname(path)) return new Response("not found", { status: 404 });
  const page = f ?? join(DIST, "index.html");
  return new Response(readFileSync(page), { headers: { "content-type": TYPES[extname(page)] ?? "application/octet-stream", "cache-control": "no-store" } });
}

export async function openApp({ port, state, bindings }) {
  rmSync(join(state, "v3", "observability"), { recursive: true, force: true }); // version 1.0 and 1.1 left request logs here
  const out = await build({ entryPoints: [join(ROOT, "src", "index.ts")], bundle: true, format: "esm", write: false, external: ["node:*"], conditions: ["workerd", "worker"], logLevel: "error" });
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: out.outputFiles[0].text, compatibilityDate: "2026-06-01", compatibilityFlags: ["nodejs_compat"],
    host: "127.0.0.1", port, cf: false, unsafeLocalExplorer: false, unsafeTriggerHandlers: false, unsafeObservability: false,
    d1Databases: { DB: DB_ID }, resourcePersistencePath: join(state, "v3"),
    bindings: { ...bindings, LOCAL: "1" }, serviceBindings: { ASSETS: file },
  }));
  try {
  await mf.ready;
  const db = await mf.getD1Database("DB");
  await db.prepare("SELECT 1").run();
  // If a new version of Miniflare ever saves somewhere else, stop here instead of losing what is written.
  const saved = join(state, "v3", "d1", "miniflare-D1DatabaseObject");
  if (!existsSync(saved) || !readdirSync(saved).some((f) => /^[0-9a-f]{64}\.sqlite$/.test(f))) throw new Error("The database did not open in its own folder, so the app stopped. Nothing was changed.");
  await db.prepare(`CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`).run();
  const done = new Set((await db.prepare(`SELECT name FROM d1_migrations`).all()).results.map((r) => r.name));
  for (const name of readdirSync(join(ROOT, "migrations")).filter((n) => n.endsWith(".sql") && !done.has(n)).sort()) {
    const sql = readFileSync(join(ROOT, "migrations", name), "utf8").replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
    await db.batch([...sql.map((s) => db.prepare(s)), db.prepare(`INSERT INTO d1_migrations (name) VALUES (?1)`).bind(name)]);
  }
  return { mf, db };
  } catch (e) { await mf.dispose().catch(() => {}); throw e; } // closed first, so the data can be locked
}
/** Runs until Ctrl+C, or until the window is closed, and then tidies up. */
export function untilStopped(mf, tidy = () => {}) {
  let ending = false;
  const end = async () => {
    if (ending) return;
    ending = true;
    let code = 0;
    try { await mf.dispose(); await tidy(); } catch (e) { console.error(`\n${e.message}\n`); code = 1; }
    process.exit(code);
  };
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) { process.removeAllListeners(s); process.on(s, end); }
  return end;
}
