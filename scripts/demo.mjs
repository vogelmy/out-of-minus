// npm run demo: an invented family, in its own database. No sign-in, nothing can be changed, no setup needed.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { demoSql } from "../demo/generate.mjs";
import { ROOT, buildWeb, portFree, stop } from "./lib.mjs";
import { openApp, untilStopped } from "./server.mjs";

const port = Number(process.env.PORT) || 8788, state = join(ROOT, ".wrangler", "demo");
if (!(await portFree(port))) stop(`Something is already running on port ${port}. If it is the demo, open http://localhost:${port}`);
buildWeb();
console.log("Making up a family...");
rmSync(state, { recursive: true, force: true });
const { mf, db } = await openApp({ port, state, bindings: { DEMO: "1" } });
const lines = demoSql().split(/;\s*(?:\n|$)/).map((l) => l.trim()).filter(Boolean);
for (let i = 0; i < lines.length; i += 100) await db.batch(lines.slice(i, i + 100).map((l) => db.prepare(l)));
untilStopped(mf, () => rmSync(state, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
console.log(`\nDemo: http://localhost:${port}   (Ctrl+C stops it)\n`);
