// npm run setup: asks two questions, makes the keys, prepares the database and builds the screens. Safe to run again.
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { ROOT, VARS, ask, buildWeb, cloudFolder, readVars, stop, wrangler } from "./lib.mjs";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const [major, minor, patch] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && (minor < 22 || (minor === 22 && patch < 2)))) stop(`This needs Node 22.22.2 or newer. You have ${process.versions.node}: https://nodejs.org`);

const cloud = cloudFolder();
if (cloud) stop(`This folder is inside "${cloud}", which copies your files to the internet. Your transactions would go with them.\nMove it somewhere else, such as your home folder, and run "npm run setup" again.\n${ROOT}`);
const vars = readVars();
if (existsSync(VARS) && vars.DASH_PASSWORD) {
  console.log("Your keys are already set (.dev.vars), so they stay as they are.");
} else {
  console.log("\nOut of Minus runs on this computer. Nothing is sent anywhere unless you connect it.\n");
  let pass = "";
  while (pass.length < 8) {
    pass = await ask("Choose a passphrase for the dashboard (8 letters or more, nothing shows while you type): ", { hidden: true });
    if (pass.length < 8) {
      if (!process.stdin.isTTY) stop("The passphrase must be 8 letters or more.");
      console.log("That one is too short.");
    } else if (/["\\\r\n]/.test(pass)) { console.log('Please leave out " and \\.'); pass = ""; if (!process.stdin.isTTY) stop("Not a usable passphrase."); }
  }
  const second = /^y/i.test(await ask("Also ask for a 6-digit code from an authenticator app? Only needed if you put it online. (y/N): "));
  const totp = second ? [...randomBytes(32)].map((b) => B32[b % 32]).join("") : "";
  writeFileSync(VARS, [
    "# Your keys. This file stays on this computer: git ignores it.",
    `DASH_PASSWORD="${pass}"`, `SESSION_SECRET="${randomBytes(32).toString("hex")}"`, `INGEST_TOKEN="${randomBytes(32).toString("hex")}"`,
    ...(totp ? [`TOTP_SECRET="${totp}"`] : []),
    "# Optional: turns on the Ask page. Your figures are sent to Anthropic to answer. https://platform.claude.com",
    '# ANTHROPIC_API_KEY="..."', "",
  ].join("\n"), { mode: 0o600 });
  try { chmodSync(VARS, 0o600); } catch { /* Windows keeps its own permissions */ }
  if (totp) console.log(`\nIn your authenticator app choose "enter a setup key":\n  Account: Out of Minus\n  Key:     ${totp.match(/.{4}/g).join(" ")}\n`);
}
console.log("Preparing the database...");
wrangler(["d1", "migrations", "apply", "DB", "--local", "--persist-to", ".wrangler/state"], { quiet: true });
console.log("Building the screens (about a minute the first time)...");
buildWeb({ force: true });
console.log('\nReady. Start it with "npm start", then open http://localhost:8787\nTo connect a bank, run "npm run bank".\n');
