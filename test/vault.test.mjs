import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeVault } from "../sync/vault.mjs";

const LOGINS = [{ name: "בנק", company: "leumi", credentials: { username: "dana", password: `p$1$$x"q'#\\ %PATH% סיסמה` } }];
const dir = (t) => { const d = mkdtempSync(join(tmpdir(), "oom-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const answers = (...a) => async () => a.shift() ?? "";
const PASS = "correct horse battery";
const withPass = (d, ...a) => makeVault(d, { ask: answers(...a), stores: {} });
const onDisk = (d) => readdirSync(d).map((f) => readFileSync(join(d, f), "utf8")).join("\n");

// Uses the real Windows, Mac or Linux key storage of the computer the test runs on.
test("a login comes back exactly, and is not readable on the disk", async (t) => {
  const d = dir(t), noKeyring = process.platform === "linux";
  const opt = () => ({ ask: noKeyring ? answers(PASS, PASS) : async () => assert.fail("the key storage was not used") });
  const v = makeVault(d, opt());
  await v.open({ create: true });
  v.write("logins.json", LOGINS);
  if (!noKeyring) assert.notEqual(JSON.parse(readFileSync(join(d, "vault.json"), "utf8")).kind, "passphrase");
  const again = makeVault(d, opt());
  await again.open();
  assert.deepEqual(again.read("logins.json", []), LOGINS);
  for (const word of ["dana", "leumi", "p$1", "סיסמה"]) assert.ok(!onDisk(d).includes(word), word);
});

test("plain-text logins from version 1.0 are encrypted and nothing readable is left", async (t) => {
  const d = dir(t);
  writeFileSync(join(d, "logins.json"), JSON.stringify(LOGINS));
  writeFileSync(join(d, "logins.json.tmp"), JSON.stringify(LOGINS));
  const v = withPass(d, PASS, PASS);
  await v.open();
  assert.deepEqual(v.read("logins.json", []), LOGINS);
  assert.ok(!onDisk(d).includes("dana"));
  assert.deepEqual(readdirSync(d).sort(), ["logins.json", "vault.json"]);
});

test("a wrong passphrase, a changed file or a lost key stops, and never looks like 'no logins'", async (t) => {
  const d = dir(t), v = withPass(d, PASS, PASS);
  await v.open({ create: true });
  v.write("logins.json", LOGINS);
  await assert.rejects(withPass(d, "not the passphrase").open(), /stay locked/);
  const f = join(d, "logins.json"), good = readFileSync(f, "utf8"), box = JSON.parse(good);
  box.data = Buffer.from(box.data, "base64").map((b, i) => (i ? b : b ^ 1)).toString("base64");
  writeFileSync(f, JSON.stringify(box));
  assert.throws(() => v.read("logins.json", []), /can't be opened/);
  writeFileSync(join(d, "us-items.secret.json"), good); // one file can't stand in for another
  assert.throws(() => v.read("us-items.secret.json", []), /can't be opened/);
  rmSync(join(d, "vault.json"));
  await assert.rejects(withPass(d, PASS, PASS).open({ create: true }), /missing/);
});

test("switching to a passphrase keeps the logins, and nothing happens when there is nothing to lock", async (t) => {
  const d = dir(t), stores = { fake: { on: process.platform, where: "a test", save: (id, key) => ({ held: key }), load: (v) => v.held } };
  await makeVault(d, { ask: async () => assert.fail("asked") }).open();
  assert.deepEqual(readdirSync(d), []);
  const v = makeVault(d, { stores });
  await v.open({ create: true });
  v.write("logins.json", LOGINS);
  await makeVault(d, { ask: answers(PASS, PASS), stores }).open({ passphrase: true });
  assert.ok(!onDisk(d).includes("held"));
  const again = withPass(d, PASS);
  await again.open();
  assert.deepEqual(again.read("logins.json", []), LOGINS);
});

test("a folder that is copied to the cloud is noticed", async () => {
  const { cloudFolder } = await import("../scripts/lib.mjs");
  for (const p of ["C:\\Users\\a\\Dropbox\\out", "C:\\Users\\a\\OneDrive - Work\\x", "/Users/a/Library/Mobile Documents/x", "/home/a/Google Drive/x"]) assert.ok(cloudFolder(p), p);
  for (const p of ["C:\\Projects\\out-of-minus", "/home/a/my-dropbox-notes/x", "/home/a/out-of-minus"]) assert.equal(cloudFolder(p), null, p);
});
