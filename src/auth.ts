/**
 * Sign-in: a passphrase, plus a 6-digit authenticator code when TOTP_SECRET is set. A correct sign-in gets a signed
 * cookie that lasts 14 days. There is deliberately no "trusted header" shortcut: a header such as
 * Cf-Access-Authenticated-User-Email can be typed by anyone unless its signed token is checked too.
 * The sync scripts do not sign in; they use their own bearer token.
 */
export interface AuthEnv { SESSION_SECRET?: string; DASH_PASSWORD?: string }

const COOKIE = "oom_session";
const TTL_SECONDS = 60 * 60 * 24 * 14;

async function hmac(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time compare, so a secret can't be guessed letter by letter from the response time. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hmac("compare", a), hmac("compare", b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

// the passphrase is part of the signing key, so changing it signs every device out
const signingKey = (env: AuthEnv) => (env.SESSION_SECRET && env.DASH_PASSWORD ? `${env.SESSION_SECRET}:${env.DASH_PASSWORD}` : null);

export async function mintCookie(env: AuthEnv, https: boolean): Promise<string> {
  const exp = String(Math.floor(Date.now() / 1000) + TTL_SECONDS);
  return `${COOKIE}=${exp}.${await hmac(signingKey(env)!, exp)}; HttpOnly;${https ? " Secure;" : ""} SameSite=Lax; Path=/; Max-Age=${TTL_SECONDS}`;
}
export const clearCookie = `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;

export async function isSignedIn(req: Request, env: AuthEnv): Promise<boolean> {
  const key = signingKey(env);
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9]+)\\.([a-f0-9]{64})(?:;|$)`));
  if (!key || !m || Number(m[1]) < Date.now() / 1000) return false;
  return sameSecret(m[2], await hmac(key, m[1]));
}

export async function checkPassphrase(supplied: string, env: AuthEnv): Promise<boolean> {
  return !!env.DASH_PASSWORD && !!env.SESSION_SECRET && sameSecret(supplied, env.DASH_PASSWORD);
}

export async function hasIngestToken(req: Request, token?: string): Promise<boolean> {
  const auth = req.headers.get("authorization") ?? "";
  return !!token && auth.startsWith("Bearer ") && sameSecret(auth.slice(7), token);
}

const T = {
  en: { title: "Sign in", app: "Out of Minus", both: "Your passphrase and the 6-digit code from your authenticator app.", one: "Enter your passphrase.", pass: "Passphrase", code: "6-digit code", go: "Sign in", bad: "Incorrect details", net: "Network error" },
  he: { title: "כניסה", app: "יוצאים מהמינוס", both: "הסיסמה וקוד בן 6 ספרות מאפליקציית האימות.", one: "יש להזין את הסיסמה.", pass: "סיסמה", code: "קוד בן 6 ספרות", go: "כניסה", bad: "הפרטים שגויים", net: "שגיאת רשת" },
};

export function loginHtml(lang: "en" | "he", totp: boolean): string {
  const t = T[lang];
  return `<!doctype html>
<html lang="${lang}" dir="${lang === "he" ? "rtl" : "ltr"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${t.title}</title>
<style>
:root{--bg:#f4f6f8;--card:#fff;--ink:#101828;--muted:#667085;--line:#e4e7ec;--accent:#4f46e5}
@media(prefers-color-scheme:dark){:root{--bg:#0d1117;--card:#161b22;--ink:#e6edf3;--muted:#8b949e;--line:#272e38;--accent:#6366f1}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,"Segoe UI",sans-serif;padding:20px}
form{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:28px;max-width:340px;width:100%}
h1{font-size:19px;margin:0 0 6px}p{color:var(--muted);font-size:13px;margin:0 0 18px}
input{width:100%;padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit;margin-bottom:10px}
button{width:100%;padding:11px;border:0;border-radius:10px;background:var(--accent);color:#fff;font:inherit;font-weight:600;cursor:pointer}
.err{color:#d92d20;font-size:13px;min-height:18px;margin-top:8px}
</style></head><body>
<form id="f"><h1>${t.app}</h1><p>${totp ? t.both : t.one}</p>
<input id="p" type="password" aria-label="${t.pass}" placeholder="${t.pass}" autofocus autocomplete="current-password">
${totp ? `<input id="c" inputmode="numeric" maxlength="6" aria-label="${t.code}" placeholder="${t.code}" autocomplete="one-time-code">` : ""}
<button id="go">${t.go}</button><div class="err" id="e" role="alert"></div></form>
<script>
var $=function(i){return document.getElementById(i)};
$('f').onsubmit=function(ev){ev.preventDefault();$('go').disabled=true;$('e').textContent='';
 fetch('/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:$('p').value,code:$('c')?$('c').value:''})})
 .then(function(r){return r.json()}).then(function(d){if(d.ok){location.reload()}else{$('e').textContent=d.error||'${t.bad}';$('go').disabled=false}})
 .catch(function(){$('e').textContent='${t.net}';$('go').disabled=false})};
</script></body></html>`;
}
