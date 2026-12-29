// The questions must stay on the screen in a real terminal: readline redraws its line, and once wiped them all.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const LIB = pathToFileURL(new URL("../scripts/lib.mjs", import.meta.url).pathname.replace(/^\/(\w:)/, "$1")).href;
/** Runs one question as if in a terminal, and returns what is left on the screen. */
function terminal(question, options, typed) {
  const code = `process.stdin.isTTY = true; process.stdin.setRawMode = () => {}; process.stdout.columns = 200;
    const { ask } = await import(${JSON.stringify(LIB)});
    const a = await ask(${JSON.stringify(question)}, ${JSON.stringify(options)}); console.log("ANSWER=" + Buffer.from(a).toString("hex")); process.exit(0);`;
  return new Promise((done) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code]);
    let out = "", sent = false;
    p.stdout.on("data", (d) => { out += d; if (!sent) { sent = true; setTimeout(() => p.stdin.write(typed), 200); } });
    p.on("exit", () => {
      const answer = Buffer.from(out.match(/ANSWER=(\w*)/)?.[1] ?? "", "hex").toString();
      done({ answer, raw: out, screen: out.split("\x1b[0J").pop() }); // everything before the last wipe is gone
    });
  });
}
test("a question stays on the screen", async () => {
  const r = await terminal("\nYour user name: ", {}, "dana\r");
  assert.match(r.screen, /Your user name: /); assert.equal(r.answer, "dana");
});
test("a hidden question stays on the screen, and the answer never shows", async () => {
  const r = await terminal("Password: ", { hidden: true }, "s3cret\x7ft\r");
  assert.match(r.raw.split("\x1b[0J").at(-1) + r.screen, /Password: \*+/);
  assert.equal(r.answer, "s3cret"); assert.doesNotMatch(r.raw.replace(/ANSWER=.*/, ""), /s3c|cre|ret/);
});
