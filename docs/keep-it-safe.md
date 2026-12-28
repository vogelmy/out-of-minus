# Keep it safe

No single setting protects everything. Each step below covers something the others don't. Do them before you connect a bank.

## Five steps

1. **Ask your bank for a view-only login.** Some banks can give a user permission to see the account but not move money: [Mizrahi-Tefahot](https://www.mizrahi-tefahot.co.il/our-academy/account-permissions/) and [Yahav](https://www.bank-yahav.co.il/digital-banking/website/) describe one on their sites. Ask yours, and use that login here. Then even a stolen login can't move your money. Compare the first sync with the bank's site, because we haven't tested view-only logins.
2. **Install system updates.** On Windows, check that your version still gets them: Windows 11 Home and Pro version 23H2 [stopped in November 2025](https://learn.microsoft.com/en-gb/windows/release-health/status-windows-11-23h2).
3. **Turn on disk encryption.** BitLocker or Device encryption on Windows, FileVault on a Mac, LUKS on Linux. Without it, someone who takes the computer can read your transactions. Keep the recovery key somewhere other than that computer.
4. **Lock the screen.** Use a password or PIN on every account on the computer, and let the screen lock by itself after a few minutes.
5. **Keep this folder out of the cloud.** `npm run setup` stops if the folder is inside Dropbox, OneDrive, Google Drive or iCloud. Check your backup program too.

## What protects what

| If this happens | What protects you |
|---|---|
| Someone copies the files or a backup | Your logins are encrypted. Your transactions and the dashboard's own keys (`.dev.vars`) are not |
| The computer is stolen while it is off | Disk encryption |
| Someone sits at your open computer | The screen lock |
| A harmful program runs as you | System updates and antivirus make it less likely. A view-only login limits the damage. Encryption doesn't stop it, because the program can do whatever you can |
| Another website or a bad script targets the dashboard | It only answers on your computer, and the browser is told to run only the dashboard's own code and to contact nothing else |

`npm run bank -- --passphrase` makes every sync ask for a passphrase. It helps if a program copies your files, but not if it watches you type.

## US accounts

Plaid never gives this app your bank password. It gives a token that can read your data, and the token is stored encrypted. To cut the access, disconnect it at [my.plaid.com](https://my.plaid.com) or on your bank's page of connected apps.

## If you think someone got in

1. From another device, change the bank password and call the bank.
2. Disconnect US banks as above, and make a new secret in the Plaid dashboard.
3. If the dashboard is online, set a new `DASH_PASSWORD`, `SESSION_SECRET`, `INGEST_TOKEN` and `TOTP_SECRET` ([step 4 here](put-it-online.md)). A new `SESSION_SECRET` signs everyone out.
