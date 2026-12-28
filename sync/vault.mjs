// Keeps bank logins and tokens encrypted on disk (AES-256-GCM, a new nonce for every write).
// The files are locked with one random key. The key itself is kept by the computer, not beside the files:
//   Windows: protected with DPAPI for your Windows user    Mac: your login Keychain    Linux: the desktop keyring
// Where none of those works, or with "npm run bank -- --passphrase", a passphrase you type protects the key instead.
import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

export const SECRET_FILES = ["logins.json", "plaid.secret.json", "us-items.secret.json"];
const KEYFILE = "vault.json", SERVICE = "out-of-minus";

function seal(key, text, label) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(label));
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return { locked: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") };
}
function unseal(key, box, label) {
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"), { authTagLength: 16 });
  d.setAAD(Buffer.from(label));
  d.setAuthTag(Buffer.from(box.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(box.data, "base64")), d.final()]).toString("utf8");
}
/** Written to the side first, so a crash can't leave half a file. */
export function writeFile(dir, name, value) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const f = join(dir, name);
  writeFileSync(`${f}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 });
  renameSync(`${f}.tmp`, f);
  try { chmodSync(f, 0o600); } catch { /* Windows keeps its own permissions */ }
}
export function readFile(dir, name) {
  const f = join(dir, name);
  if (!existsSync(f)) return undefined;
  try { return JSON.parse(readFileSync(f, "utf8")); } catch { throw new Error(`${f} is damaged, so nothing was changed.`); } // never show its content
}

// Keys go through stdin, never on a command line, where other programs could see them.
function run(cmd, args, input) {
  const r = spawnSync(cmd, args, { input, encoding: "utf8", windowsHide: true, timeout: 60_000 });
  return r.status === 0 ? r.stdout.trim() : null;
}
function dpapi(verb, text) {
  const ps = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return run(ps, ["-NoProfile", "-NonInteractive", "-Command",
    `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); $e=[Text.Encoding]::UTF8.GetBytes('${SERVICE}'); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${verb}($b,$e,'CurrentUser'))`], text);
}
const STORES = {
  windows: { on: "win32", where: "your Windows user", save: (_, key) => { const blob = dpapi("Protect", key); return blob && { blob }; }, load: (v) => dpapi("Unprotect", v.blob) },
  mac: {
    on: "darwin", where: "your Mac's Keychain",
    save: (id, key) => run("/usr/bin/security", ["-i"], `add-generic-password -U -s ${SERVICE} -a ${id} -w ${key}\n`) !== null ? {} : null,
    load: (v) => run("/usr/bin/security", ["find-generic-password", "-s", SERVICE, "-a", v.id, "-w"]),
  },
  linux: {
    on: "linux", where: "your desktop keyring",
    save: (id, key) => run("secret-tool", ["store", "--label=Out of Minus", "service", SERVICE, "id", id], key) !== null ? {} : null,
    load: (v) => run("secret-tool", ["lookup", "service", SERVICE, "id", v.id]),
  },
};
const stretch = (pass, salt) => scryptSync(pass.normalize("NFC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 2 ** 20 });

export function makeVault(dir, { ask, platform = process.platform, stores = STORES } = {}) {
  let key = null;
  const files = () => SECRET_FILES.filter((n) => existsSync(join(dir, n)));

  function keep(v, k) {
    writeFile(dir, KEYFILE, v);
    key = k;
  }
  async function withPassphrase(k) {
    let pass = "";
    while (pass.length < 12) {
      pass = await ask("Choose a passphrase to lock your logins (12 letters or more, nothing shows while you type): ", { hidden: true });
      if (pass.length < 12 && !process.stdin.isTTY) throw new Error("The passphrase must be 12 letters or more.");
    }
    if ((await ask("The same passphrase again: ", { hidden: true })) !== pass) throw new Error("The two passphrases are different, so nothing was changed.");
    const salt = randomBytes(16);
    keep({ v: 1, kind: "passphrase", salt: salt.toString("base64"), box: seal(stretch(pass, salt), k.toString("base64"), KEYFILE) }, k);
    return "your passphrase. It can't be recovered if you forget it";
  }
  async function create(passphrase) {
    const k = randomBytes(32), b64 = k.toString("base64"), id = randomBytes(8).toString("hex");
    if (!passphrase) for (const [kind, s] of Object.entries(stores)) {
      if (s.on !== platform) continue;
      const extra = s.save(id, b64), v = { v: 1, kind, id, ...extra };
      if (extra && s.load(v) === b64) { keep(v, k); return s.where; }
    }
    if (!passphrase) console.log("This computer has no key storage that can be used here, so a passphrase will lock your logins.");
    return withPassphrase(k);
  }
  async function load(v) {
    if (v.kind === "passphrase") {
      for (let i = 0; i < 3; i++) {
        const pass = await ask("Passphrase for your saved logins: ", { hidden: true });
        try { return Buffer.from(unseal(stretch(pass, Buffer.from(v.salt, "base64")), v.box, KEYFILE), "base64"); }
        catch { console.log("That passphrase does not open them."); if (!process.stdin.isTTY) break; }
      }
      throw new Error("The saved logins stay locked. No bank was contacted.");
    }
    const b64 = stores[v.kind]?.load(v), k = Buffer.from(b64 || "", "base64");
    if (k.length !== 32) throw new Error(`Your saved logins can't be opened. They only open on the computer and for the user that saved them. No bank was contacted.\nIf this is a new computer or user, delete the folder ${dir} and add your logins again.`);
    return k;
  }

  const vault = {
    /** Call once before reading or writing a secret file. Also locks files left open by an older version. */
    async open({ create: make = false, passphrase = false } = {}) {
      const v = readFile(dir, KEYFILE), found = files();
      const open = found.filter((n) => !readFile(dir, n)?.locked);
      if (v) key = await load(v);
      else if (found.length > open.length) throw new Error(`The key file ${join(dir, KEYFILE)} is missing, so your saved logins can't be opened. No bank was contacted.\nPut it back from a backup, or delete the folder ${dir} and add your logins again.`);
      else if (make || open.length) console.log(`Your logins are locked with ${await create(passphrase)}.`);
      if (v && passphrase && v.kind !== "passphrase") console.log(`Your logins are now locked with ${await withPassphrase(key)}.`);
      for (const n of open) {
        const plain = readFile(dir, n), box = seal(key, JSON.stringify(plain), n);
        if (!isDeepStrictEqual(JSON.parse(unseal(key, box, n)), plain)) throw new Error(`${n} could not be locked, so it was left as it was.`);
        writeFile(dir, n, box);
      }
      for (const n of SECRET_FILES) rmSync(join(dir, `${n}.tmp`), { force: true });
      if (open.length) console.log("Logins saved by an older version were plain text. They are encrypted now.");
    },
    read(name, fallback) {
      const box = readFile(dir, name);
      if (box === undefined) return fallback;
      if (!key || !box?.locked) throw new Error(`${name} is not open.`);
      try { return JSON.parse(unseal(key, box, name)); }
      catch { throw new Error(`${name} was changed or damaged and can't be opened, so nothing was overwritten. No bank was contacted.`); }
    },
    write(name, value) {
      if (!key) throw new Error(`${name} was not saved, because the vault is not open.`);
      writeFile(dir, name, seal(key, JSON.stringify(value), name));
    },
  };
  return vault;
}
