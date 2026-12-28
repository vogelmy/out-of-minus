// npm run backup: one file with your transactions and settings, locked with a passphrase, that opens on any computer.
// npm run restore FILE: puts it back. Bank logins and keys are left out on purpose; add those again on a new computer.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { openBytes, passphraseKey, sealBytes } from "../sync/vault.mjs";
import { flush, openData, pack, unpack } from "./data.mjs";
import { openKeys, vault } from "./keys.mjs";
import { ROOT, ask, stop } from "./lib.mjs";

const LABEL = "backup";
await openKeys();
const data = openData(vault);
if (data.running()) stop("Close Out of Minus first (Ctrl+C in its window), then run this again.");
try {
  if (process.argv[2] === "restore") {
    const from = process.argv[3] && resolve(process.env.INIT_CWD || ".", process.argv[3]);
    if (!from || !existsSync(from)) stop("Say which file: npm run restore my-backup.oom");
    const box = readFileSync(from), pass = await ask("The backup's passphrase: ", { hidden: true });
    const plain = openBytes(passphraseKey(pass, box.subarray(0, 16)), LABEL, box.subarray(16));
    data.close(); // what is here now is locked and kept
    const tmp = `${data.live}.restore`;
    rmSync(tmp, { recursive: true, force: true });
    unpack(plain, tmp);
    if (existsSync(data.locked)) { const keep = `${data.locked}.before-${Date.now()}`; renameSync(data.locked, keep); console.log(`Your data from before is kept in ${join(".wrangler", basename(keep))}`); }
    renameSync(tmp, data.live);
    data.close();
    console.log("The backup is back in place.");
  } else {
    data.open();
    const plain = pack(data.live);
    data.close();
    let pass = "";
    while (pass.length < 12) {
      pass = await ask("Choose a passphrase for this backup (12 letters or more, nothing shows while you type): ", { hidden: true });
      if (pass.length < 12 && !process.stdin.isTTY) stop("The passphrase must be 12 letters or more.");
    }
    if ((await ask("The same passphrase again: ", { hidden: true })) !== pass) stop("The two passphrases are different, so no backup was made.");
    const salt = randomBytes(16), key = passphraseKey(pass, salt), out = join(ROOT, "backups");
    mkdirSync(out, { recursive: true, mode: 0o700 });
    const name = join(out, `out-of-minus-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.oom`);
    writeFileSync(name, Buffer.concat([salt, sealBytes(key, LABEL, plain)]), { mode: 0o600 });
    flush(name);
    if (!openBytes(key, LABEL, readFileSync(name).subarray(16)).equals(plain)) stop("The backup could not be read back. Don't rely on it.");
    console.log(`Saved and checked: ${name}\nWithout the passphrase nobody can open it, and that includes you.`);
  }
} catch (e) { stop(e.message); }
