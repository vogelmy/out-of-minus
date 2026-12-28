// npm run us:link: opens Plaid's own sign-in window on a page that only this computer can reach.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { ask, stop } from "../../scripts/lib.mjs";
import { openVault, read, write } from "../common.mjs";
import { plaid } from "./plaid.mjs";

await openVault({ create: true });
if (!read("plaid.secret.json", null)) {
  console.log("\nYou need your own Plaid keys: https://dashboard.plaid.com/developers/keys\n");
  const client_id = await ask("client_id: "), secret = await ask("secret (hidden): ", { hidden: true });
  const env = /^y/i.test(await ask("Is it a sandbox secret, for testing with fake banks? (y/N): ")) ? "sandbox" : "production";
  if (!client_id || !secret) stop("Both keys are needed.");
  write("plaid.secret.json", { client_id, secret, env });
}
const PORT = 8790, key = randomBytes(24).toString("hex"), nonce = randomBytes(16).toString("base64");
// only this page's own script and Plaid's may run, and it may only talk to this computer and to Plaid
const CSP = `default-src 'none'; script-src 'nonce-${nonce}' https://cdn.plaid.com/link/v2/stable/link-initialize.js; style-src 'unsafe-inline'; frame-src https://cdn.plaid.com; connect-src 'self' https://production.plaid.com https://sandbox.plaid.com; img-src 'self' data: https://cdn.plaid.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const page = `<!doctype html><meta charset="utf-8"><title>Link a US bank</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:16px/1.5 system-ui;max-width:32rem;margin:15vh auto;padding:0 1rem}button{font:inherit;padding:.7rem 1.2rem;border:0;border-radius:.6rem;background:#4f46e5;color:#fff;cursor:pointer}</style>
<h1>Link a US bank or card</h1><p>Plaid opens your bank's sign-in. Your password goes to the bank and Plaid, not to this app.</p><button id="go">Choose a bank</button><p id="msg" role="status"></p>
<script src="https://cdn.plaid.com/link/v2/stable/link-initialize.js"></script><script nonce="${nonce}">
const msg=t=>{document.getElementById('msg').textContent=t};
const post=async(p,b)=>{const r=await fetch(p,{method:'POST',headers:{'content-type':'application/json','x-key':'${key}'},body:JSON.stringify(b||{})});const j=await r.json();if(!r.ok)throw new Error(j.error);return j};
document.getElementById('go').onclick=async()=>{try{const{link_token}=await post('/token');Plaid.create({token:link_token,
onSuccess:async(public_token,m)=>{try{const r=await post('/save',{public_token,institution:m.institution&&m.institution.name});msg(r.institution+' is linked. Link another, or close this page and run "npm run sync".')}catch(e){msg(e.message)}},
onExit:e=>{if(e)msg(e.display_message||e.error_message||'Closed.')}}).open()}catch(e){msg(e.message)}};</script>`;

createServer(async (req, res) => {
  const reply = (status, data) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
  // another website open in the browser must not be able to use this page
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) return reply(403, { error: "no" });
  if (req.method === "GET" && req.url === "/") { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "content-security-policy": CSP, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }); return res.end(page); }
  if (req.method !== "POST" || req.headers["x-key"] !== key) return reply(403, { error: "no" });
  try {
    let raw = "";
    for await (const c of req) { raw += c; if (raw.length > 20_000) return reply(413, { error: "too long" }); }
    const body = JSON.parse(raw || "{}");
    if (req.url === "/token") {
      const { link_token } = await plaid("/link/token/create", { client_name: "Out of Minus", user: { client_user_id: "me" }, products: ["transactions"], transactions: { days_requested: 365 }, country_codes: ["US"], language: "en" });
      return reply(200, { link_token });
    }
    if (req.url === "/save") {
      const { access_token, item_id } = await plaid("/item/public_token/exchange", { public_token: body.public_token });
      const institution = String(body.institution || "US bank").slice(0, 60);
      write("us-items.secret.json", [...read("us-items.secret.json", []).filter((i) => i.item_id !== item_id), { item_id, access_token, institution }]);
      console.log(`${institution} is linked.`);
      return reply(200, { institution });
    }
    reply(404, { error: "not found" });
  } catch (e) { reply(500, { error: e.message }); }
}).listen(PORT, "127.0.0.1", () => console.log(`\nOpen http://localhost:${PORT} in your browser. Ctrl+C when you are done.\n`));
