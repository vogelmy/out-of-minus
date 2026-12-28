// npm run bank: add, replace or remove a bank or card login. They are saved encrypted, on this computer only.
//   npm run bank -- --passphrase   lock them with a passphrase, asked for at every sync
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ask, npm } from "../scripts/lib.mjs";
import { COMPANIES, openVault, read, write } from "./common.mjs";
import { findBrowser } from "./browser.mjs";

const here = dirname(fileURLToPath(import.meta.url));
if (!existsSync(join(here, "node_modules", "israeli-bank-scrapers"))) {
  console.log("Installing the bank reader (once)...");
  // a browser you already have is used; otherwise the reader brings its own
  // exactly the versions that were tested, and no package may run its own code while installing
  npm("ci --ignore-scripts --no-fund --no-audit", { cwd: here });
  if (!findBrowser()) npm("exec -- puppeteer browsers install chrome", { cwd: here });
}
const { SCRAPERS } = await import("israeli-bank-scrapers");
const LABEL = { username: "User name", userCode: "User code", id: "ID number (teudat zehut)", nationalID: "ID number (teudat zehut)", num: "Identification code (kod mezahe)", card6Digits: "Last 6 digits of the card", password: "Password", email: "Email", phoneNumber: "Phone number, like +972501234567" };

console.log(`
Before you add a login, know what this does:
  - It signs in as you and reads your transactions. It cannot move money.
  - Your bank's terms may not allow automatic sign-in, and repeated wrong passwords can lock you out.
  - The login is saved encrypted on this computer. A program running as you could still open it, so use a computer you trust.
`);
await openVault({ create: true, passphrase: process.argv.includes("--passphrase") });
const logins = read("logins.json", []);
if (logins.length) console.log(`Saved: ${logins.map((l) => l.name).join(", ")}\n`);
const names = Object.keys(COMPANIES).filter((c) => SCRAPERS[c]);
names.forEach((c, i) => console.log(`${String(i + 1).padStart(3)}. ${COMPANIES[c]}`));
const choice = await ask(`\nNumber to add${logins.length ? ', or "remove NAME"' : ""} (Enter to stop): `);
if (/^remove\s+/i.test(choice)) {
  const name = choice.replace(/^remove\s+/i, "");
  const rest = logins.filter((l) => l.name.toLowerCase() !== name.toLowerCase());
  if (rest.length === logins.length) console.log(`There is no login called "${name}".`);
  else { write("logins.json", rest); console.log(`Removed "${name}". Its transactions stay on the dashboard.`); }
} else if (names[Number(choice) - 1]) {
  const company = names[Number(choice) - 1];
  const name = await ask(`A name for it, such as "${COMPANIES[company].split(" · ")[0]}": `, { fallback: COMPANIES[company].split(" · ")[0] });
  const credentials = {};
  for (const f of SCRAPERS[company].loginFields) {
    if (f === "otpCodeRetriever" || f === "otpLongTermToken") continue; // asked for while syncing
    credentials[f] = await ask(`${LABEL[f] ?? f}: `, { hidden: f === "password" });
  }
  if (Object.values(credentials).some((v) => !v)) { console.log("Something was left empty, so nothing was saved."); process.exit(1); }
  write("logins.json", [...logins.filter((l) => l.name !== name), { name, company, credentials }]);
  const state = read("state.json", {});
  if (state[name]) { state[name] = { ...state[name], fails: 0, credentialFails: 0, paused: false, lastError: null }; write("state.json", state); }
  console.log(`\nSaved "${name}". With the dashboard running, run "npm run sync".`);
}
