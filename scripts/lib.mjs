import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const VARS = join(ROOT, ".dev.vars");
const WRANGLER = join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false" };

export function stop(message) { console.error(`\n${message}\n`); process.exit(1); }

/** Dropbox and the like would copy your transactions and keys to the internet. Returns the service's name, or null. */
export function cloudFolder(path = ROOT) {
  const parts = path.split(/[\\/]/), known = [/^(dropbox)\b/i, /^(onedrive)\b/i, /^(google ?drive|my drive)\b/i, /^(iclouddrive|mobile documents|com~apple~clouddocs)$/i, /^(cloudstorage)$/i];
  return parts.find((p) => known.some((k) => k.test(p))) ?? null;
}

export function readVars() {
  if (!existsSync(VARS)) return {};
  return Object.fromEntries(readFileSync(VARS, "utf8").split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
}

export function npm(args, { cwd = ROOT, extraEnv = {} } = {}) {
  // npm is a .cmd file on Windows, which only starts through a shell; the arguments here are all fixed text
  const r = spawnSync(`npm ${args}`, { cwd, stdio: "inherit", shell: true, env: { ...env, ...extraEnv } });
  if (r.status !== 0) stop(`"npm ${args}" did not finish. The lines above say why.`);
}
export function wrangler(args, { quiet = false } = {}) {
  const r = spawnSync(process.execPath, [WRANGLER, ...args], { cwd: ROOT, stdio: quiet ? "pipe" : "inherit", env: { ...env, CI: "1" }, encoding: "utf8" });
  if (r.status !== 0) stop(`The database step failed.\n${quiet ? `${r.stdout}\n${r.stderr}` : ""}`);
}
export function buildWeb({ force = false } = {}) {
  if (!existsSync(join(ROOT, "web", "node_modules"))) npm("install --no-fund --no-audit", { cwd: join(ROOT, "web") });
  if (force || !existsSync(join(ROOT, "web", "dist", "index.html"))) npm("run build", { cwd: join(ROOT, "web") });
}
export async function portFree(port) {
  return new Promise((done) => { const s = createServer().once("error", () => done(false)).once("listening", () => s.close(() => done(true))).listen(port, "127.0.0.1"); });
}
/** Runs the app on this computer only. Nothing on the network can reach it. */
export function serve({ port, persist, vars = [] }) {
  const p = spawn(process.execPath, [WRANGLER, "dev", "--local", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", persist, "--show-interactive-dev-session=false", ...vars.flatMap((v) => ["--var", v])],
    { cwd: ROOT, stdio: "inherit", env });
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => p.kill(s));
  p.on("exit", (code) => process.exit(code ?? 0));
}

/** Ask in the terminal. `hidden` shows nothing while typing. */
let queue = null; // answers piped in, for scripts and tests
export async function ask(question, { hidden = false, fallback = "" } = {}) {
  if (!process.stdin.isTTY) {
    if (!queue) { queue = []; for await (const l of createInterface({ input: process.stdin })) queue.push(l); }
    return (queue.shift() ?? "").trim() || fallback;
  }
  process.stdout.write(question);
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = () => {};
  return new Promise((done) => {
    rl.on("SIGINT", () => { rl.close(); process.stdout.write("\n"); process.exit(1); });
    rl.question("", (a) => { rl.close(); if (hidden) process.stdout.write("\n"); done(a.trim() || fallback); });
  });
}
