// npm start: opens the dashboard on this computer. When it closes, the transactions are locked again.
import { openData } from "./data.mjs";
import { openKeys, vault } from "./keys.mjs";
import { buildWeb, portFree, stop } from "./lib.mjs";
import { openApp, untilStopped } from "./server.mjs";

const port = Number(process.env.PORT) || 8787;
const { DASH_PASSWORD, SESSION_SECRET, INGEST_TOKEN, TOTP_SECRET, ANTHROPIC_API_KEY, CLAUDE_MODEL } = await openKeys();
if (!DASH_PASSWORD) stop('First run "npm run setup".');
const data = openData(vault);
try { data.clearCrash(); } catch (e) { stop(e.message); }
if (!(await portFree(port))) stop(`Something is already running on port ${port}. If it is Out of Minus, open http://localhost:${port}`);
buildWeb();
try { data.open(); } catch (e) { stop(e.message); }
let app;
try {
  app = await openApp({ port, state: data.live, bindings: { DASH_PASSWORD, SESSION_SECRET, INGEST_TOKEN, ...(TOTP_SECRET && { TOTP_SECRET }), ...(ANTHROPIC_API_KEY && { ANTHROPIC_API_KEY }), ...(CLAUDE_MODEL && { CLAUDE_MODEL }) } });
} catch (e) { data.close(); stop(e.message); }
data.noteWorkers();
untilStopped(app.mf, () => { data.close(); console.log("\nClosed. Your data is locked."); });
console.log(`\nOut of Minus: http://localhost:${port}\nPress Ctrl+C to close it. Your data is locked when it closes.\n`);
