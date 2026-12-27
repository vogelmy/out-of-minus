# Put it online

You don't need this. The app works fully on your own computer. Do it only if you want to open the dashboard from your phone or share it with your partner.

**What changes:** your balances and transactions will be stored in your Cloudflare account, and the sign-in page will be reachable by anyone who finds the address. Your bank logins still stay on your computer. Use a long passphrase and the 6-digit code.

You need a [Cloudflare](https://dash.cloudflare.com/sign-up) account. Run these in the project folder.

1. Sign in, and create the database. It prints a `database_id`.

   ```
   npx wrangler login
   npx wrangler d1 create out-of-minus
   ```

2. Copy `wrangler.jsonc` to a new file called `wrangler.deploy.jsonc`, and put your `database_id` in the copy. Git ignores that file.

3. Prepare the database and publish. Until step 4 is done nobody can sign in, including you.

   ```
   npx wrangler d1 migrations apply DB --remote -c wrangler.deploy.jsonc
   npm run build
   npx wrangler deploy -c wrangler.deploy.jsonc
   ```

4. Set the four secrets. Each command asks for the value. Use new values, not the ones in `.dev.vars`.

   ```
   npx wrangler secret put DASH_PASSWORD -c wrangler.deploy.jsonc
   npx wrangler secret put SESSION_SECRET -c wrangler.deploy.jsonc
   npx wrangler secret put INGEST_TOKEN -c wrangler.deploy.jsonc
   npx wrangler secret put TOTP_SECRET -c wrangler.deploy.jsonc
   ```

   For `SESSION_SECRET` and `INGEST_TOKEN`, make a random value with the first command below. For `TOTP_SECRET`, use the second one, and also type it into your authenticator app as a setup key.

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   node -e "console.log([...require('crypto').randomBytes(32)].map(b=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b%32]).join(''))"
   ```

5. Send your transactions there. Set `OOM_URL` to the address that step 3 printed and `OOM_TOKEN` to your `INGEST_TOKEN`, then run `npm run sync`.

   ```
   # Mac and Linux
   OOM_URL=https://your-address OOM_TOKEN=your-token npm run sync
   ```

   ```
   # Windows PowerShell
   $env:OOM_URL="https://your-address"; $env:OOM_TOKEN="your-token"; npm run sync
   ```

Never set `DEMO` on a copy with real data. It turns the sign-in off.

Sign-in allows 8 wrong tries in 15 minutes from one address. If you also put Cloudflare Access in front, keep the passphrase: this app deliberately does not trust Access headers, because a header can be faked if its signature isn't checked.
