import { buildWeb, portFree, readVars, serve, stop, wrangler } from "./lib.mjs";
if (!readVars().DASH_PASSWORD) stop('First run "npm run setup".');
const port = Number(process.env.PORT) || 8787;
if (!(await portFree(port))) stop(`Something is already running on port ${port}. If it is Out of Minus, open http://localhost:${port}`);
wrangler(["d1", "migrations", "apply", "DB", "--local", "--persist-to", ".wrangler/state"], { quiet: true });
buildWeb();
console.log(`\nOut of Minus: http://localhost:${port}   (Ctrl+C stops it)\n`);
serve({ port, persist: ".wrangler/state" });
