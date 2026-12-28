import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeData, pack, unpack } from "../scripts/data.mjs";
import { openApp } from "../scripts/server.mjs";
import { openBytes, sealBytes } from "../sync/vault.mjs";

const key = randomBytes(32), vault = { sealBytes: (l, b) => sealBytes(key, l, b), openBytes: (l, b) => openBytes(key, l, b) };
const dir = (t) => { const d = mkdtempSync(join(tmpdir(), "oom-")); t.apps = []; t.after(async () => { for (const a of t.apps) await a.dispose().catch(() => {}); rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }); return d; };
const put = (d, text) => { mkdirSync(join(d, "open", "v3"), { recursive: true }); writeFileSync(join(d, "open", "v3", "db.sqlite"), text); };
const get = (d) => readFileSync(join(d, "open", "v3", "db.sqlite"), "utf8");

test("transactions are locked when the app closes and come back when it opens", (t) => {
  const d = dir(t), data = makeData(d, vault);
  put(d, "SECRET groceries");
  data.close();
  assert.deepEqual(readdirSync(d), ["data.locked"]);
  assert.ok(!readFileSync(join(d, "data.locked"), "latin1").includes("SECRET"));
  data.open();
  assert.equal(get(d), "SECRET groceries");
});

test("being cut off never loses data, and the newest copy wins", (t) => {
  const d = dir(t), data = makeData(d, vault);
  put(d, "old"); data.close(); data.open();
  put(d, "new"); // power cut here: the readable copy is newer than the locked one
  data.open();
  assert.equal(get(d), "new");
  mkdirSync(join(d, "open.tmp")); writeFileSync(join(d, "open.tmp", "half"), "x"); // cut off while opening
  data.close(); data.open();
  assert.equal(get(d), "new");
  data.close();
  mkdirSync(join(d, "open.old")); writeFileSync(join(d, "open.old", "half"), "x"); // cut off while tidying up
  data.open();
  assert.equal(get(d), "new");
  assert.ok(!existsSync(join(d, "open.old")));
});

test("data from version 1.1 is taken over once; later a developer tool's own database is left out", (t) => {
  const d = dir(t), data = makeData(d, vault), legacy = (text) => { mkdirSync(join(d, "state", "v3"), { recursive: true }); writeFileSync(join(d, "state", "v3", "db.sqlite"), text); };
  legacy("mine"); data.open(); assert.equal(get(d), "mine"); data.close();
  legacy("empty"); data.open(); assert.equal(get(d), "mine"); data.close();
  assert.ok(!existsSync(join(d, "state")) && readdirSync(d).some((f) => f.startsWith("state.not-used-")));
});

test("a file that could not be opened again is never locked away", (t) => {
  const d = dir(t), data = makeData(d, vault);
  put(d, "x"); writeFileSync(join(d, "open", "my notes.txt"), "x");
  assert.throws(() => data.close(), /does not belong/);
  assert.equal(get(d), "x");
});

test("a changed file or a wrong key stops, and the locked file stays", (t) => {
  const d = dir(t), data = makeData(d, vault);
  put(d, "x"); data.close();
  const f = join(d, "data.locked"), good = readFileSync(f), bad = Buffer.from(good);
  bad[bad.length - 1] ^= 1;
  writeFileSync(f, bad);
  assert.throws(() => data.open(), /changed or damaged/);
  assert.ok(existsSync(f) && !existsSync(join(d, "open")));
});

test("a backup can't write outside its folder", (t) => {
  const d = dir(t);
  for (const path of ["../evil", "a/../../evil", "/evil", "C:\\evil", "C:/evil"]) {
    const head = Buffer.from(JSON.stringify([{ path, size: 1 }])), len = Buffer.alloc(4);
    len.writeUInt32BE(head.length);
    assert.throws(() => unpack(Buffer.concat([len, head, Buffer.from("x")]), join(d, "in")), /not an Out of Minus backup/, path);
  }
  put(d, "x");
  unpack(pack(join(d, "open")), join(d, "copy"));
  assert.equal(readFileSync(join(d, "copy", "v3", "db.sqlite"), "utf8"), "x");
});

const freePort = () => new Promise((r) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const KEYS = { DASH_PASSWORD: "a long passphrase", SESSION_SECRET: "s".repeat(64), INGEST_TOKEN: "t" };

test("what the app saves is still there after it is closed, locked and opened again", async (t) => {
  const d = dir(t), data = makeData(d, vault);
  const count = async (db) => (await db.prepare("SELECT COUNT(*) n FROM accounts").first()).n;
  for (let i = 0; i < 3; i++) {
    data.open();
    const { mf, db } = await openApp({ port: await freePort(), state: data.live, bindings: KEYS });
    t.apps.push(mf); // closed before the folder is removed, even when a check fails
    assert.equal(await count(db), i);
    await db.prepare("INSERT INTO accounts (id, name, institution, type) VALUES (?1, 'SECRET', 'b', 'Bank')").bind(`a${i}`).run();
    // the file name versions 1.0 and 1.1 used; if it changes, an upgrade would start empty
    assert.ok(existsSync(join(data.live, "v3", "d1", "miniflare-D1DatabaseObject", "9ba2b04bf514d9facfd57ed57d849e77241a7adc99d1c1545d06688b43d84248.sqlite")));
    await mf.dispose();
    data.close();
    assert.deepEqual(readdirSync(d), i ? ["data.locked", "data.locked.before"] : ["data.locked"]);
  }
});

test("the running app has no side door: no database browser, no debugger, no other address", async (t) => {
  const d = dir(t), port = await freePort();
  const { mf, db } = await openApp({ port, state: d, bindings: { DASH_PASSWORD: "a long passphrase", SESSION_SECRET: "s".repeat(64), INGEST_TOKEN: "t" } });
  t.apps.push(mf);
  await db.prepare("INSERT INTO accounts (id, name, institution, type) VALUES ('a', 'SECRET', 'b', 'Bank')").run();
  const id = "00000000-0000-0000-0000-000000000000";
  for (const p of ["/cdn-cgi/explorer/api/d1/database", "/cdn-cgi/local/explorer/api/d1/database", "/cdn-cgi/explorer", "/cdn-cgi/mf/scheduled", "/cdn-cgi/handler/scheduled", "/api/overview", "/..%2f..%2fpackage.json"]) {
    const r = await fetch(`http://127.0.0.1:${port}${p}`), body = await r.text();
    assert.ok(r.status >= 400, `${p} ${r.status}`);
    assert.ok(!body.includes("SECRET") && !body.includes("miniflare.db") && !body.includes("esbuild"), p);
  }
  const q = await fetch(`http://127.0.0.1:${port}/cdn-cgi/explorer/api/d1/database/${id}/raw`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sql: "select name from accounts" }) });
  assert.ok(q.status >= 400);
  assert.ok(!(await q.text()).includes("SECRET"));
  await assert.rejects(fetch("http://127.0.0.1:9229/json"));
});
