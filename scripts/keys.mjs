// The dashboard's own keys. They are kept encrypted with the bank logins, not in a readable file.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { openVault, read, vault, write } from "../sync/common.mjs";
import { VARS } from "./lib.mjs";

export async function openKeys() {
  await openVault({ create: true });
  let keys = read("keys.json", {});
  if (existsSync(VARS)) { // version 1.0 and 1.1 kept them readable in .dev.vars
    const old = Object.fromEntries(readFileSync(VARS, "utf8").split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/)).filter((m) => m && m[2]).map((m) => [m[1], m[2]]));
    keys = { ...old, ...keys };
    write("keys.json", keys);
    if (!isDeepStrictEqual(read("keys.json"), keys)) throw new Error("The keys could not be locked, so nothing was changed.");
    rmSync(VARS);
    console.log("The dashboard's keys were in a readable file. They are encrypted now.");
  }
  return keys;
}
export const saveKeys = (keys) => write("keys.json", keys);
export { vault };
