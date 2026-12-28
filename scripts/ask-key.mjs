// npm run ask:key: turns the Ask page on or off. The key is saved encrypted.
import { openKeys, saveKeys } from "./keys.mjs";
import { ask } from "./lib.mjs";
const { ANTHROPIC_API_KEY, ...keys } = await openKeys();
console.log("\nThe Ask page sends your question and the figures it needs to Anthropic, which charges you for use: https://platform.claude.com\n");
const key = await ask(`Anthropic API key (nothing shows while you type${ANTHROPIC_API_KEY ? '; type "off" to remove the saved one' : ""}): `, { hidden: true });
if (key === "off") { saveKeys(keys); console.log("The Ask page is off."); }
else if (key) { saveKeys({ ...keys, ANTHROPIC_API_KEY: key }); console.log('Saved. Restart the app with "npm start".'); }
else console.log("Nothing was changed.");
