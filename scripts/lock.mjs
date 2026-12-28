// npm run lock: locks the transactions if the app was cut off before it could, for example by a power cut.
import { openData } from "./data.mjs";
import { openKeys, vault } from "./keys.mjs";
import { stop } from "./lib.mjs";
await openKeys();
const data = openData(vault);
if (data.running()) stop("Out of Minus is open. Close it with Ctrl+C and it locks by itself.");
data.close();
console.log("Your data is locked.");
