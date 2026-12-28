# Out of Minus

**A family money dashboard for Israel that tells you the month you will be debt-free.** It puts Israeli and US accounts together and runs on your own computer.

[עברית](README.he.md)

![The debt-free plan: a date, what is owed, and a slider for paying extra](docs/images/plan.png)

*Every number in these pictures is invented.*

Most budget apps show where the money went. This one starts with the two questions a family in overdraft asks:

- **Are we still losing money each month?** Yes or no, from what really came in and went out. Card bills and transfers between your own accounts are left out, so nothing is counted twice.
- **When does it end?** The month the last debt is gone. Move a slider to see what an extra ₪500 a month does to that date.

There is also a page to go through together as a couple, one number for "what can we spend today", budgets, a spending search, savings goals, pensions and insurance.

## What it looks like

**Home:** how the month is going.

![The home page: how the month is going, with invented numbers](docs/images/home.png)

**Family:** the page to go through together.

![The family page, with invented numbers](docs/images/family.png)

**In Hebrew:** the same debt-free plan, right to left.

![The debt-free plan in Hebrew](docs/images/plan-he.png)

## Try it first, with a made-up family

You need [Node.js](https://nodejs.org) 22.22.2 or newer. Download this repository, open a terminal in its folder and run:

```
npm install
npm run demo
```

Open http://localhost:8788. There are no logins, and nothing there can be changed.

## Use it with your own accounts

```
npm run setup    # choose a passphrase; prepares everything
npm start        # keep this window open, then go to http://localhost:8787
```

Then, in a second terminal:

```
npm run bank     # add an Israeli bank or card
npm run sync     # read the transactions
```

Run `npm run sync` whenever you want fresh numbers. Then open **Debt-free plan** and add your loans, because banks don't report those in a usable way. An overdraft is picked up from the bank balance.

Google Chrome or Microsoft Edge is used to read the banks. Without either, a browser is downloaded for it.

## Before you connect a bank, please read this

- **Your bank may not allow it.** The sync signs in to the bank's website as you. That may be against your bank's terms, and it could affect who is responsible if something goes wrong. Check first. It is your decision and your risk.
- **It can lock you out.** Repeated wrong passwords can block an online account. The sync pauses a login after two refused sign-ins, or at once if the bank says the account is blocked, but it can't promise a lock won't happen.
- **Your bank logins are saved encrypted, but they are not out of reach.** The key is held by Windows, the Mac Keychain or the Linux keyring for your user, so a copied file or a backup can't be opened elsewhere. A harmful program running as you, or someone sitting at your unlocked computer, could still get to them. To be asked for a passphrase at every sync, run `npm run bank -- --passphrase`.
- **Your transactions and the dashboard's own keys are not encrypted** (`.wrangler/` and `.dev.vars`). Turn on disk encryption (BitLocker, FileVault or LUKS), and choose a dashboard passphrase you don't use anywhere else.
- **It only reads.** There is no code here that moves money. The saved logins are still your real logins, so protect them.
- **Do the five steps in [Keep it safe](docs/keep-it-safe.md) first.** They take about 20 minutes, not counting the time your computer needs to encrypt its disk.
- **This is not financial advice.** The date is arithmetic on the numbers you give it. For serious debt, speak to a professional or a free service such as Paamonim.

## What leaves your computer

Your figures stay in a database file inside this folder. The dashboard only answers on your own computer. Connections go out only for these:

| When | To whom | What |
|---|---|---|
| Sync | Your banks and card companies | Your login, as if you signed in yourself |
| Sync | Bank of Israel | A request for exchange rates, nothing about you |
| Only if you link a US bank | Plaid | Your US transactions pass through Plaid |
| Only if you add investments | Yahoo Finance | The symbols you hold |
| Only if you turn on the Ask page | Anthropic | Your question, balances, debts, budgets, and any transactions it looks up |

## Which accounts work

**Israel**, through [israeli-bank-scrapers](https://github.com/eshaham/israeli-bank-scrapers): Hapoalim, Leumi, Discount, Mizrahi-Tefahot, Mercantile, First International, Otsar HaHayal, Massad, Pagi, Yahav, Union, One Zero, Isracard, American Express Israel, Cal, Max, Behatsdaa and Beyahad Bishvilha. Banks change their sites, so any of these can stop working until that project is updated. **This version has been tested with a real login at one Israeli bank. The other banks, the cards and the US connections have only been tested with simulated data**, so start with one account and compare the numbers with your bank's site.

**United States**, two ways:

- `npm run us:link` with your own free or paid [Plaid](https://plaid.com) keys. Which banks you can reach depends on your Plaid account.
- Download a card's activity as CSV, put it in `sync/us/import/`, and run `npm run sync`. The file name becomes the card's name.

Dollars are turned into shekels at the Bank of Israel rate.

## Settings

- **The month can start on any day from 1 to 28**, to match your salary or card billing day.
- **Hebrew or English.** In Hebrew, the menu and the Home, Debt-free plan, Family, Simple, Spending, Budget, Review and Settings pages are translated. The other pages, and the tips and alerts, are still in English. Help is welcome: the words are in `web/src/i18n.ts`.
- **Spending groups** are yours to rename and change.
- **The Ask page** answers questions about your money. It is off until you add your own `ANTHROPIC_API_KEY` to `.dev.vars`, and Anthropic charges you for use.

## How the date is worked out

Each month, every debt grows by its interest and gets its normal payment. Any extra goes to the debt with the highest interest, or the smallest one if you prefer quick wins. When a debt clears, its payment moves to the next. If the payments don't cover the interest, it says there is no date instead of making one up. The code is short: [`src/payoff.ts`](src/payoff.ts).

It uses fixed rates. It doesn't model prime-linked or index-linked loans, so check large loans against your bank's own schedule.

## Good to know

- **Backup:** stop the app and copy the `.wrangler/state` folder. It holds all your data.
- **Update:** download the new version over the old one, then run `npm install` and `npm run setup`. Your keys and data stay. Logins saved by version 1.0 as plain text are encrypted the next time you run `npm run bank` or `npm run sync`. Delete any old copies or backups of `sync/data` too.
- **New computer:** add your bank logins again there. The saved ones only open where they were saved, unless you locked them with a passphrase.
- **On your phone:** it only opens on the computer that runs it. To reach it elsewhere, see [Put it online](docs/put-it-online.md), and read the warnings there first.
- **Tests:** `npm test` and `npm run typecheck`.

## Credits

- The screens grew out of [FamilyCFO](https://github.com/nmazuz/familycfo) (MIT).
- Israeli banks are read by [israeli-bank-scrapers](https://github.com/eshaham/israeli-bank-scrapers) (MIT), which does the hardest part of this.
- Built with Claude Code.

MIT licence: see [LICENSE](LICENSE) and [THIRD_PARTY.md](THIRD_PARTY.md). Not connected to any bank, to Plaid or to Anthropic.
