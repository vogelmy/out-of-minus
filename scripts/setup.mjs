// npm run setup: asks two questions, makes the keys and builds the screens. Safe to run again.
//   npm run setup -- --new-passphrase   if you forgot the dashboard's passphrase
import { randomBytes } from "node:crypto";
import { openKeys, saveKeys } from "./keys.mjs";
import { ROOT, ask, buildWeb, cloudFolder, stop } from "./lib.mjs";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const [major, minor, patch] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && (minor < 22 || (minor === 22 && patch < 2)))) stop(`This needs Node 22.22.2 or newer. You have ${process.versions.node}: https://nodejs.org`);

const cloud = cloudFolder();
if (cloud) stop(`This folder is inside "${cloud}", which copies your files to the internet. Your transactions would go with them.\nMove it somewhere else, such as your home folder, and run "npm run setup" again.\n${ROOT}`);
const keys = await openKeys();
if (keys.DASH_PASSWORD && !process.argv.includes("--new-passphrase")) {
  console.log("Your keys are already set, so they stay as they are.");
} else {
  console.log("\nOut of Minus runs on this computer. Nothing is sent anywhere unless you connect it.\n");
  let pass = "";
  while (pass.length < 12) {
    pass = await ask("Choose a passphrase for the dashboard (12 letters or more, nothing shows while you type): ", { hidden: true });
    if (pass.length < 12) {
      if (!process.stdin.isTTY) stop("The passphrase must be 12 letters or more.");
      console.log("That one is too short. Three or four words together work well.");
    }
  }
  const totp = keys.TOTP_SECRET || (/^y/i.test(await ask("Also ask for a 6-digit code from an authenticator app? (y/N): ")) ? [...randomBytes(32)].map((b) => B32[b % 32]).join("") : "");
  // a new signing key signs out every device that was signed in
  saveKeys({ ...keys, DASH_PASSWORD: pass, SESSION_SECRET: randomBytes(32).toString("hex"), INGEST_TOKEN: keys.INGEST_TOKEN || randomBytes(32).toString("hex"), ...(totp && { TOTP_SECRET: totp }) });
  if (totp && !keys.TOTP_SECRET) console.log(`\nIn your authenticator app choose "enter a setup key":\n  Account: Out of Minus\n  Key:     ${totp.match(/.{4}/g).join(" ")}\n`);
}
console.log("Building the screens (about a minute the first time)...");
buildWeb({ force: true });
console.log('\nReady. Start it with "npm start", then open http://localhost:8787\nTo connect a bank, run "npm run bank".\n');
