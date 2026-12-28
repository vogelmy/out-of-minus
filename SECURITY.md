# Security

Please don't open a public issue for a security problem. Use **Report a vulnerability** on this repository's Security tab.

Never include real bank logins, tokens, account numbers or transactions in an issue, a pull request or a screenshot. `npm run demo` gives you invented data to show a problem with.

## How logins are kept

Bank logins and Plaid tokens in `sync/data/` are encrypted with AES-256-GCM. The key is protected by Windows (DPAPI, for your user), the Mac Keychain, the Linux keyring, or a passphrase you choose. See [`sync/vault.mjs`](sync/vault.mjs).

This protects against copied files, backups and other users of the computer. It does not protect against a harmful program running as you. `.dev.vars` (the dashboard's own keys) and `.wrangler/` (your transactions) are not encrypted, so use disk encryption.

`.dev.vars`, `sync/data/`, `sync/us/import/` and `.wrangler/` hold your keys, logins and figures. Git ignores them. Don't remove those lines from `.gitignore`.
