// npm run demo: an invented family, in its own database. No sign-in, nothing can be changed, no setup needed.
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { demoSql } from "../demo/generate.mjs";
import { ROOT, buildWeb, portFree, serve, stop, wrangler } from "./lib.mjs";

const port = Number(process.env.PORT) || 8788, persist = ".wrangler/demo", seed = join(ROOT, "demo", "seed.sql");
if (!(await portFree(port))) stop(`Something is already running on port ${port}. If it is the demo, open http://localhost:${port}`);
buildWeb();
console.log("Making up a family...");
rmSync(join(ROOT, persist), { recursive: true, force: true });
wrangler(["d1", "migrations", "apply", "DB", "--local", "--persist-to", persist], { quiet: true });
writeFileSync(seed, demoSql());
wrangler(["d1", "execute", "DB", "--local", "--persist-to", persist, "--file", seed, "--yes"], { quiet: true });
console.log(`\nDemo: http://localhost:${port}   (Ctrl+C stops it)\n`);
serve({ port, persist, vars: ["DEMO:1"] });
