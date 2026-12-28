// npm run test:app: uses the whole app the way a person does, in a temporary copy, with invented data. No bank is contacted.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), ".."), WIN = process.platform === "win32";
const home = mkdtempSync(join(tmpdir(), "oom-app-")), at = (...p) => join(home, ...p);
const DASH = "a dashboard passphrase", VAULT = "a vault passphrase", BACKUP = "a backup passphrase", SECRETS = ["ZZGROCER", DASH, "a new dashboard one"];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (s) => console.log(`- ${s}`);

const skip = new Set(["node_modules", ".git", ".wrangler", "data", "backups", "import"]);
cpSync(SRC, home, { recursive: true, filter: (f) => f === SRC || (!f.slice(SRC.length + 1).split(sep).some((p) => skip.has(p)) && !/\.dev\.vars|\.log$/.test(f)) });
const links = ["", "web"].filter((d) => existsSync(join(SRC, d, "node_modules"))); // a fresh download has no web one yet
for (const d of links) symlinkSync(join(SRC, d, "node_modules"), at(d, "node_modules"), "junction");
const port = await new Promise((r) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const env = { ...process.env, PORT: String(port), OOM_URL: `http://localhost:${port}` };
const byPass = () => existsSync(at("sync", "data", "vault.json")) && JSON.parse(readFileSync(at("sync", "data", "vault.json"), "utf8")).kind === "passphrase";
const unlock = () => (byPass() ? [VAULT] : []);

function npm(script, answers = [], ok = 0) {
  const r = spawnSync(`npm run ${script}`, { cwd: home, env, shell: true, encoding: "utf8", input: [...answers, ""].join("\n"), timeout: 180_000 });
  assert.equal(r.status, ok, `npm run ${script}\n${r.stdout}\n${r.stderr}`);
  return r.stdout + r.stderr;
}
/** Setup asks for a vault passphrase only where the computer has no key storage, so try without one first. */
function setup(pass) {
  const r = spawnSync("node scripts/setup.mjs", { cwd: home, env, shell: true, encoding: "utf8", input: [pass, "n", ""].join("\n"), timeout: 180_000 });
  if (r.status === 0 && !byPass()) return;
  rmSync(at("sync", "data"), { recursive: true, force: true });
  npm("setup", [VAULT, VAULT, pass, "n"]);
}

const ctrl = at("ctrl.ps1");
writeFileSync(ctrl, `param([int]$id,[string]$how)
Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("kernel32")] public static extern bool FreeConsole(); [DllImport("kernel32")] public static extern bool AttachConsole(uint p); [DllImport("kernel32")] public static extern bool SetConsoleCtrlHandler(IntPtr h, bool a); [DllImport("kernel32")] public static extern bool GenerateConsoleCtrlEvent(uint e, uint g); [DllImport("kernel32")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
[void][W.K]::FreeConsole(); if (-not [W.K]::AttachConsole($id)) { exit 3 }
if ($how -eq 'close') { [void][W.K]::PostMessage([W.K]::GetConsoleWindow(), 0x10, 0, 0) } else { [void][W.K]::SetConsoleCtrlHandler([IntPtr]::Zero, $true); [void][W.K]::GenerateConsoleCtrlEvent(0, 0); Start-Sleep -Milliseconds 500 }`);
// a program started in the background is told to ignore Ctrl+C, so that is switched off first
const opener = at("open.ps1");
writeFileSync(opener, `Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("kernel32")] public static extern bool SetConsoleCtrlHandler(IntPtr h, bool a);'; [void][W.K]::SetConsoleCtrlHandler([IntPtr]::Zero, $false); (Start-Process cmd.exe -ArgumentList '/c npm start > app.log 2>&1 < stdin.txt' -WorkingDirectory '${home}' -WindowStyle Hidden -PassThru).Id`);
const ps = (...a) => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", ...a], { encoding: "utf8", windowsHide: true, env });

/** Opens the app in its own terminal, like a person does. */
async function start() {
  const log = at("app.log"), stdin = at("stdin.txt");
  rmSync(log, { force: true });
  writeFileSync(stdin, unlock().map((l) => `${l}\n`).join(""));
  const pid = WIN
    ? Number(ps("-File", opener).trim())
    : (() => { const p = spawn("sh", ["-c", "npm start > app.log 2>&1 < stdin.txt"], { cwd: home, env, detached: true, stdio: "ignore" }); p.unref(); return p.pid; })();
  const text = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
  for (let i = 0; i < 240 && !text().includes("Press Ctrl+C"); i++) await wait(500);
  assert.ok(text().includes("Press Ctrl+C"), `it did not start:\n${text()}`);
  return { pid, app: Number(readFileSync(at(".wrangler", "running"), "utf8").split(" ")[0]) };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function end({ pid, app }, how) {
  if (how === "crash") process.kill(app, "SIGKILL");
  else if (WIN) { try { ps("-File", ctrl, "-id", String(pid), "-how", how); } catch (e) { if (how !== "close") throw e; } } // closing the window closes the helper too
  else process.kill(-pid, how === "close" ? "SIGHUP" : "SIGINT");
  for (let i = 0; i < 80 && alive(app); i++) await wait(250);
  assert.ok(!alive(app), `it did not stop after: ${how}\n${readFileSync(at("app.log"), "utf8")}`);
  await wait(1500);
}
async function look(pass) {
  const url = `http://localhost:${port}`;
  const l = await fetch(`${url}/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pass }) });
  assert.equal(l.status, 200, "sign-in");
  const cookie = l.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(`${url}/`, { headers: { cookie } })).status, 200);
  assert.ok((await fetch(`${url}/cdn-cgi/explorer/api/d1/database`)).status >= 400);
  return (await (await fetch(`${url}/api/transactions?all=1`, { headers: { cookie } })).json()).transactions.map((t) => t.description).sort();
}
function readable() {
  const hits = [], walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) walk(f); else if (e.isFile() && statSync(f).size) { const t = readFileSync(f, "latin1"); if (SECRETS.some((s) => t.includes(s))) hits.push(f); } } };
  for (const d of [".wrangler", "sync/data", "sync/us/import", "backups"]) if (existsSync(at(d))) walk(at(d));
  return hits;
}
const locked = () => { assert.ok(!existsSync(at(".wrangler", "open")), "the readable database is still there"); assert.ok(existsSync(at(".wrangler", "data.locked"))); assert.deepEqual(readable(), []); };
const csv = (text) => { mkdirSync(at("sync", "us", "import"), { recursive: true }); writeFileSync(at("sync", "us", "import", "Test Card.csv"), `Date,Description,Amount\n${text}\n`); };

let run;
try {
  step("setup"); setup(DASH);
  assert.ok(!existsSync(at(".dev.vars")));
  mkdirSync(at("sync", "data"), { recursive: true });
  writeFileSync(at("sync", "data", "fx.json"), JSON.stringify({ USD: 3.5, EUR: 4, GBP: 5 }));

  step("start, sync a card file, Ctrl+C"); run = await start();
  csv("2026-12-01,ZZGROCER ONE,-10.00"); npm("sync", unlock());
  assert.ok(!existsSync(at("sync", "us", "import", "Test Card.csv")));
  assert.deepEqual(await look(DASH), ["ZZGROCER ONE"]);
  npm("backup", [...unlock(), BACKUP, BACKUP], 1); // refused while the app is open
  await end(run, "ctrl-c"); locked();

  step("start again, sync more, close the window"); run = await start();
  csv("2026-12-02,ZZGROCER TWO,-20.00"); npm("sync", unlock());
  assert.deepEqual(await look(DASH), ["ZZGROCER ONE", "ZZGROCER TWO"]);
  await end(run, "close");
  console.log(`  after closing the window: ${existsSync(at(".wrangler", "open")) ? "readable until the next start or npm run lock" : "locked"}`);
  npm("lock", unlock()); locked();

  step("a developer tool makes its own database; a crash"); mkdirSync(at(".wrangler", "state", "v3", "d1"), { recursive: true });
  run = await start(); csv("2026-12-03,ZZGROCER THREE,-30.00"); npm("sync", unlock());
  await end(run, "crash"); run = await start();
  const all = ["ZZGROCER ONE", "ZZGROCER THREE", "ZZGROCER TWO"];
  assert.deepEqual(await look(DASH), all); await end(run, "ctrl-c"); locked();

  step("the key file is lost: stop, and keep the data"); const key = readFileSync(at("sync", "data", "vault.json"));
  rmSync(at("sync", "data"), { recursive: true });
  npm("setup", [VAULT, VAULT, DASH, "n"], 1);
  assert.ok(existsSync(at(".wrangler", "data.locked")) && !existsSync(at("sync", "data", "vault.json")));
  mkdirSync(at("sync", "data")); writeFileSync(at("sync", "data", "vault.json"), key);

  step("lock with a passphrase instead, back up, remove everything, restore");
  if (!byPass()) npm("setup", ["a new dashboard one", "n"]); else npm("setup", [VAULT, "a new dashboard one", "n"]);
  const { makeVault } = await import("../sync/vault.mjs");
  if (!byPass()) await makeVault(at("sync", "data"), { ask: async () => VAULT }).open({ passphrase: true });
  assert.ok(byPass());
  run = await start(); assert.deepEqual(await look("a new dashboard one"), all); await end(run, "ctrl-c"); locked();
  npm("backup", [VAULT, BACKUP, BACKUP]);
  assert.deepEqual(readable(), []);
  const file = readdirSync(at("backups"))[0];
  npm("remove", ["delete", VAULT]);
  assert.ok(!existsSync(at(".wrangler")) && !existsSync(at("sync", "data")));
  setup(DASH);
  npm(`restore backups/${file}`, [...unlock(), "the wrong passphrase"], 1);
  npm(`restore backups/${file}`, [...unlock(), BACKUP]); locked();
  run = await start(); assert.deepEqual(await look(DASH), all); await end(run, "ctrl-c"); locked();
  npm("remove", ["delete", ...unlock()]);
  console.log("\nEverything works.");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  try { run = { app: Number(readFileSync(at(".wrangler", "running"), "utf8").split(" ")[0]) }; } catch { /* it is closed */ }
  if (run && alive(run.app)) { try { process.kill(run.app, "SIGKILL"); } catch { /* gone */ } await wait(1500); }
  for (const d of links) rmSync(at(d, "node_modules"), { force: true, recursive: false }); // the link, not what it points to
  try { rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); } catch (e) { console.error(`left behind: ${home} (${e.code})`); }
}
