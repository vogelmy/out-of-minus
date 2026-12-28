// npm run online: remembers the address and sync token of a copy you put online, encrypted. "npm run online -- off" goes back.
import { openKeys, saveKeys } from "./keys.mjs";
import { ask, stop } from "./lib.mjs";
const { ONLINE_URL, ONLINE_TOKEN, ...keys } = await openKeys();
if (process.argv[2] === "off") { saveKeys(keys); console.log('"npm run sync" sends to this computer again.'); process.exit(0); }
if (ONLINE_URL) console.log(`Now: ${ONLINE_URL}`);
const url = (await ask("The address, starting with https:// : ")).replace(/\/$/, "");
if (!/^https:\/\/[\w.-]+$/.test(url)) stop("The address must start with https:// and have nothing after the name.");
const token = await ask("Your INGEST_TOKEN (nothing shows while you type): ", { hidden: true });
if (token.length < 32) stop("That token is too short. Nothing was changed.");
saveKeys({ ...keys, ONLINE_URL: url, ONLINE_TOKEN: token });
console.log(`Saved. "npm run sync" now sends to ${url}`);
