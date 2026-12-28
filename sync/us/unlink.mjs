// npm run us:unlink: cuts the access to a US bank at Plaid and deletes its token here.
import { ask } from "../../scripts/lib.mjs";
import { openVault, read, write } from "../common.mjs";
import { plaid } from "./plaid.mjs";

await openVault();
const items = read("us-items.secret.json", []);
if (!items.length) { console.log("No US bank is linked."); process.exit(0); }
items.forEach((i, n) => console.log(`${n + 1}. ${i.institution}`));
const it = items[Number(await ask("Number to disconnect (Enter to stop): ")) - 1];
if (!it) { console.log("Nothing was changed."); process.exit(0); }
try { await plaid("/item/remove", { access_token: it.access_token }); }
catch (e) {
  // the token is kept, because without it the access could not be cut from here
  if (!["ITEM_NOT_FOUND", "INVALID_ACCESS_TOKEN"].includes(e.code)) { console.log(`Plaid could not disconnect it (${e.message}), so nothing was changed. You can also do it at https://my.plaid.com`); process.exit(1); }
}
write("us-items.secret.json", items.filter((i) => i !== it));
console.log(`${it.institution} is disconnected. Its transactions stay on the dashboard.`);
