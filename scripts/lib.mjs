import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const VARS = join(ROOT, ".dev.vars"); // where versions 1.0 and 1.1 kept the keys

export function stop(message) { console.error(`\n${message}\n`); process.exit(1); }

/** Dropbox and the like would copy your transactions and keys to the internet. Returns the service's name, or null. */
export function cloudFolder(path = ROOT) {
  const parts = path.split(/[\\/]/), known = [/^(dropbox)\b/i, /^(onedrive)\b/i, /^(google ?drive|my drive)\b/i, /^(iclouddrive|mobile documents|com~apple~clouddocs)$/i, /^(cloudstorage)$/i];
  return parts.find((p) => known.some((k) => k.test(p))) ?? null;
}

export function npm(args, { cwd = ROOT, extraEnv = {} } = {}) {
  // npm is a .cmd file on Windows, which only starts through a shell; the arguments here are all fixed text
  const r = spawnSync(`npm ${args}`, { cwd, stdio: "inherit", shell: true, env: { ...process.env, ...extraEnv } });
  if (r.status !== 0) stop(`"npm ${args}" did not finish. The lines above say why.`);
}
export function buildWeb({ force = false } = {}) {
  if (!existsSync(join(ROOT, "web", "node_modules"))) npm("ci --ignore-scripts --no-fund --no-audit", { cwd: join(ROOT, "web") });
  if (force || !existsSync(join(ROOT, "web", "dist", "index.html"))) npm("run build", { cwd: join(ROOT, "web") });
}
export async function portFree(port) {
  return new Promise((done) => { const s = createServer().once("error", () => done(false)).once("listening", () => s.close(() => done(true))).listen(port, "127.0.0.1"); });
}
/** Ask in the terminal. `hidden` shows a * for each letter. */
let queue = null; // answers piped in, for scripts and tests
export async function ask(question, { hidden = false, fallback = "" } = {}) {
  if (!process.stdin.isTTY) {
    if (!queue) { queue = []; for await (const l of createInterface({ input: process.stdin })) queue.push(l); }
    return (queue.shift() ?? "").trim() || fallback;
  }
  const [, before, text] = question.match(/^(\n*)([^]*)$/);
  process.stdout.write(before);
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true, historySize: 0 });
  return new Promise((done) => {
    rl.on("SIGINT", () => { rl.close(); process.stdout.write("\n"); process.exit(1); });
    // The question goes to readline itself: it redraws the line, which wipes a question written separately.
    rl.question(text, (a) => { rl.close(); done(a.trim() || fallback); });
    if (hidden) rl._writeToOutput = (s) => process.stdout.write(/^[\r\n]+$/.test(s) ? s : s.startsWith(text) ? text + "*".repeat(s.length - text.length) : "*".repeat(s.length));
  });
}
