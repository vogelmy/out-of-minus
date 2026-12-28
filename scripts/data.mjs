// Where the transactions live, and how they are locked when the app is not running.
//   app open:   .wrangler/open       the database, readable, because it is in use
//   app closed: .wrangler/data.locked   one encrypted file (AES-256-GCM, the same key as the bank logins)
//               .wrangler/data.locked.before   the one from the time before, also encrypted
// Versions 1.0 and 1.1 used .wrangler/state. Developer tools still create that folder, so it is only taken over once.
// Every step writes to the side, checks, and only then renames, so stopping halfway never loses data.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { ROOT, stop } from "./lib.mjs";

const SAFE = (p) => /^[\w.-]+(\/[\w.-]+)*$/.test(p) && !p.split("/").includes("..");
/** Really on the disk, not only in the computer's memory, before anything else is removed. */
export function flush(file) {
  const fd = openSync(file, "r+");
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** On Windows a virus scanner can hold a file for a moment. */
function move(from, to) {
  for (let i = 0; ; i++) {
    try { return renameSync(from, to); }
    catch (e) { if (i >= 25 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e; nap(200); }
  }
}
/** The database program that belongs to this app. On Mac and Linux it outlives an app that was killed; on Windows it does not. */
const workers = () => (process.platform === "win32" ? [] : (spawnSync("ps", ["-A", "-o", "pid=,ppid=,comm="], { encoding: "utf8" }).stdout ?? "").split("\n")
  .map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter((m) => m && /workerd/.test(m[3])).map((m) => ({ pid: Number(m[1]), parent: Number(m[2]) })));
const sha = (b) => createHash("sha256").update(b).digest("hex");
export function pack(dir) {
  const files = [], walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : files.push(join(d, e.name)); };
  walk(dir);
  const bodies = files.map((f) => readFileSync(f)), names = files.map((f) => relative(dir, f).split(sep).join("/"));
  const odd = names.find((n) => !SAFE(n)); // it could be locked but never opened again
  if (odd) throw new Error(`There is a file here that does not belong to the app: ${join(dir, odd)}. Move it away and try again. Nothing was changed.`);
  const head = Buffer.from(JSON.stringify(names.map((path, i) => ({ path, size: bodies[i].length }))));
  const len = Buffer.alloc(4);
  len.writeUInt32BE(head.length);
  return Buffer.concat([len, head, ...bodies]);
}
export function unpack(buf, dir) {
  const n = buf.readUInt32BE(0), list = JSON.parse(buf.subarray(4, 4 + n).toString("utf8"));
  let at = 4 + n;
  for (const f of list) {
    // a backup file from someone else must not be able to write outside this folder
    if (!SAFE(String(f.path)) || !(f.size >= 0)) throw new Error("This file is not an Out of Minus backup.");
    const to = join(dir, ...f.path.split("/"));
    mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
    writeFileSync(to, buf.subarray(at, at + f.size), { mode: 0o600 });
    at += f.size;
  }
  if (at !== buf.length) throw new Error("This backup is cut short.");
}

export function makeData(base, vault) {
  const live = join(base, "open"), locked = join(base, "data.locked"), before = `${locked}.before`, old = join(base, "open.old"), tmp = join(base, "open.tmp"), busy = join(base, "running"), legacy = join(base, "state");
  const noted = () => readFileSync(busy, "utf8").split(/\s+/).filter(Boolean).map(Number);
  let beat;
  const gone = (p) => rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  const data = {
    live, locked,
    running() {
      // the file is touched every few seconds, because after a crash its number can belong to another program
      try { if (Date.now() - statSync(busy).mtimeMs > 60_000) return false; const [pid] = noted(); process.kill(pid, 0); return pid !== process.pid; }
      catch (e) { return e.code === "EPERM"; }
    },
    /** Call when the app has started, so a leftover can be recognised after a crash. */
    noteWorkers() { writeFileSync(busy, [process.pid, ...workers().filter((w) => w.parent === process.pid).map((w) => w.pid)].join(" ")); },
    /** Stops the database program of a run that was killed. It would keep the data open and the address busy. */
    clearCrash() {
      if (!existsSync(busy) || data.running()) return;
      const [app, ...left] = noted();
      if (app === process.pid) return;
      const still = () => workers().filter((w) => left.includes(w.pid));
      for (const w of still()) { try { process.kill(w.pid, "SIGKILL"); } catch { /* it just ended */ } }
      for (let i = 0; i < 50 && still().length; i++) nap(100);
      if (still().length) throw new Error("A part of the last run is still open and could not be stopped. Restart the computer and try again. Nothing was changed.");
    },
    /** Makes the database readable for this run. */
    open() {
      if (data.running()) stop("Out of Minus is already open in another window. Close it there first (Ctrl+C).");
      data.clearCrash();
      mkdirSync(base, { recursive: true, mode: 0o700 });
      writeFileSync(busy, String(process.pid));
      clearInterval(beat);
      beat = setInterval(() => { try { const now = new Date(); utimesSync(busy, now, now); } catch { /* the next one will do */ } }, 5000);
      beat.unref();
      gone(tmp);
      if (existsSync(legacy) && !existsSync(live)) {
        if (existsSync(locked) || existsSync(old)) {
          const aside = join(base, `state.not-used-${Date.now()}`);
          move(legacy, aside);
          console.log(`Another tool made its own database here. It is not used, and was moved to ${aside}`);
        } else move(legacy, live);
      }
      if (existsSync(live)) gone(old); // the last run was cut off before it could lock, so this is the newest copy
      else if (existsSync(locked)) {
        unpack(vault.openBytes("data", readFileSync(locked)), tmp);
        move(tmp, live);
        gone(old);
      } else if (existsSync(old)) move(old, live);
      mkdirSync(live, { recursive: true, mode: 0o700 });
    },
    /** Locks it again and removes the readable copy. */
    close() {
      data.clearCrash();
      if (existsSync(legacy) && !existsSync(live) && !existsSync(locked) && !existsSync(old)) move(legacy, live);
      if (existsSync(live)) {
        const plain = pack(live);
        writeFileSync(`${locked}.tmp`, vault.sealBytes("data", plain), { mode: 0o600 });
        if (sha(vault.openBytes("data", readFileSync(`${locked}.tmp`))) !== sha(plain)) throw new Error("Your data could not be locked, so it was left as it was.");
        flush(`${locked}.tmp`);
        if (existsSync(locked)) move(locked, before);
        move(`${locked}.tmp`, locked);
        gone(old);
        move(live, old); // from here on the locked file is the real one
        gone(old);
      }
      clearInterval(beat);
      gone(busy);
    },
  };
  return data;
}
export const openData = (vault) => makeData(join(ROOT, ".wrangler"), vault);
