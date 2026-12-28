# Security

Please don't open a public issue for a security problem. Use **Report a vulnerability** on this repository's Security tab.

Never include real bank logins, tokens, account numbers or transactions in an issue, a pull request or a screenshot. `npm run demo` gives you invented data to show a problem with.

## How your data is kept

Everything is encrypted with AES-256-GCM and one random key. The key is protected by Windows (DPAPI, for your user), the Mac Keychain, the Linux keyring, or a passphrase you choose (scrypt). See [`sync/vault.mjs`](sync/vault.mjs) and [`scripts/data.mjs`](scripts/data.mjs).

| What | Where | Readable when |
|---|---|---|
| Bank logins, Plaid tokens, the dashboard's keys | `sync/data/` | Never on the disk |
| Transactions, debts, budgets, settings | `.wrangler/data.locked` | While the app is open, in `.wrangler/open`. After a crash, until the next clean close or `npm run lock` |
| Backups | `backups/*.oom` | Only with the backup's own passphrase |
| Names of your logins, sync times and errors, exchange rates | `sync/data/state.json`, `fx.json` | Always. No passwords or amounts |

## What else is closed by default

- The app answers only on this computer, only to its own address, and takes changes only from its own pages. It doesn't use `wrangler dev`, which opens a database browser and a debugger that ask for no passphrase.
- Online, sign-in is refused unless a 6-digit code and a passphrase of 12 letters or more are set.
- The Ask page can only suggest changes. Text written by shops can't change anything without your click.
- Packages are installed at fixed versions and may not run code while installing. Every change is checked for known problems, and tested on Windows, Mac and Linux.

## What this doesn't cover

A harmful program running as you can do what you can, including reading all of this. So can someone at your unlocked computer. Deleting a file does not always wipe it from an SSD, so use disk encryption as well.

`.dev.vars`, `sync/data/`, `sync/us/import/`, `backups/` and `.wrangler/` are ignored by Git. Don't remove those lines from `.gitignore`.
