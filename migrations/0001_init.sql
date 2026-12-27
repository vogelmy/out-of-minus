-- Out of Minus: the whole schema. Dates are plain Israel calendar days (YYYY-MM-DD).
-- Money is in shekels; negative = money out.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, institution TEXT,
  type TEXT,                          -- Bank | Credit Card | Investment | Loan | Manual
  balance REAL, has_balance INTEGER DEFAULT 1, updated_at TEXT
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL,
  date TEXT NOT NULL,                 -- YYYY-MM-DD in Israel
  month TEXT NOT NULL,                -- YYYY-MM of the budget month it falls in (see settings.month_start_day)
  description TEXT, amount REAL NOT NULL, category TEXT, memo TEXT, pending INTEGER DEFAULT 0,
  installment_number INTEGER, installment_total INTEGER,
  excluded INTEGER DEFAULT 0,         -- 1 = money moving (own transfer, card bill, business), not spending
  exclude_reason TEXT,
  kind TEXT, matched_txn_id TEXT,     -- set by the reconciliation step
  created_at TEXT
);
CREATE INDEX idx_txn_month ON transactions(month, excluded);
CREATE INDEX idx_txn_desc ON transactions(description);
CREATE INDEX idx_txn_date ON transactions(date);
CREATE INDEX idx_txn_account ON transactions(account_id);
CREATE INDEX idx_txn_reason ON transactions(exclude_reason);
CREATE INDEX idx_txn_cat ON transactions(category, month);

CREATE TABLE budgets (category TEXT PRIMARY KEY, monthly_limit REAL NOT NULL, sort_order INTEGER DEFAULT 0);

CREATE TABLE debts (
  id TEXT PRIMARY KEY, lender TEXT, name TEXT,
  kind TEXT,                          -- loan | mortgage | card | family | other
  balance REAL, monthly_payment REAL, payments_left INTEGER,
  rate REAL,                          -- yearly, as a decimal: 0.075 = 7.5%
  account_id TEXT,                    -- optional: take the balance from this synced account instead
  note TEXT, sort_order INTEGER DEFAULT 0, updated_at TEXT
);

-- whole_word = 1 stops a short card name matching inside another word
CREATE TABLE exclusion_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT, pattern TEXT NOT NULL, reason TEXT,
  whole_word INTEGER DEFAULT 0, active INTEGER DEFAULT 1
);
CREATE TABLE category_rules (id INTEGER PRIMARY KEY AUTOINCREMENT, pattern TEXT NOT NULL, category TEXT NOT NULL, created_at TEXT);
CREATE TABLE category_renames (from_name TEXT PRIMARY KEY, to_name TEXT NOT NULL);
CREATE TABLE review_log (key TEXT PRIMARY KEY, action TEXT, value TEXT, note TEXT, answered_at TEXT);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE snapshots (date TEXT PRIMARY KEY, bank_total REAL, debt_total REAL, net REAL);
CREATE TABLE login_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, finished_at TEXT, status TEXT, accounts_count INTEGER, txn_count INTEGER,
  providers_ok TEXT, providers_failed TEXT, error TEXT
);
CREATE TABLE provider_health (
  provider TEXT PRIMARY KEY, last_ok TEXT, last_fail TEXT, fails INTEGER NOT NULL DEFAULT 0,
  last_error TEXT, paused INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
);
CREATE TABLE recon_links (
  bank_txn_id TEXT PRIMARY KEY, card_account_ids TEXT, method TEXT, bill REAL, explained_amount REAL, checked_at TEXT
);

CREATE TABLE funds (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  monthly_target REAL DEFAULT 0, balance REAL DEFAULT 0, goal_amount REAL, goal_date TEXT, notes TEXT
);
CREATE TABLE assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  type TEXT NOT NULL,                 -- bank_savings | deposit | pension | keren_hishtalmut | kupat_gemel | real_estate | other
  provider TEXT, owner TEXT, value REAL DEFAULT 0, currency TEXT DEFAULT 'ILS',
  monthly_deposit REAL, management_fee TEXT, liquid_date TEXT, track TEXT, notes TEXT, updated_at TEXT
);
CREATE TABLE holdings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT NOT NULL, name TEXT, quantity REAL NOT NULL,
  buy_price REAL, buy_date TEXT, currency TEXT DEFAULT 'USD', manual_price REAL, broker TEXT
);
CREATE TABLE quotes (symbol TEXT PRIMARY KEY, price REAL, currency TEXT, fetched_at TEXT);
CREATE TABLE policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, type TEXT, provider TEXT,
  premium_monthly REAL, match_pattern TEXT, coverage TEXT, renewal_date TEXT, notes TEXT
);
CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT);
CREATE TABLE businesses (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT);
CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, color TEXT, start_date TEXT, end_date TEXT, budget REAL, notes TEXT
);
CREATE TABLE txn_tags (txn_id TEXT NOT NULL, tag_id INTEGER NOT NULL, PRIMARY KEY (txn_id, tag_id));
CREATE TABLE txn_business (txn_id TEXT PRIMARY KEY, business_id INTEGER NOT NULL);
CREATE TABLE txn_member (txn_id TEXT PRIMARY KEY, member_id INTEGER NOT NULL);
CREATE TABLE account_member (account_id TEXT PRIMARY KEY, member_id INTEGER NOT NULL);
CREATE TABLE planned (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL,
  category TEXT, status TEXT DEFAULT 'planned'
);

-- Bank rows that pay a credit card bill. They only ever apply to money leaving a Bank account, and the reconciliation
-- step checks each one against the card's own charges. Edit them in Settings.
INSERT INTO exclusion_rules (pattern, reason, whole_word) VALUES
  ('ישראכרט', 'card_bill', 1), ('כאל', 'card_bill', 1), ('ויזה כאל', 'card_bill', 1), ('כ.א.ל', 'card_bill', 1),
  ('מקס איט', 'card_bill', 1), ('לאומי קארד', 'card_bill', 1), ('max it', 'card_bill', 1),
  ('אמריקן אקספרס', 'card_bill', 1), ('דיינרס', 'card_bill', 1), ('כרטיסי אשראי', 'card_bill', 1), ('כרטיס אשראי', 'card_bill', 1),
  ('isracard', 'card_bill', 1), ('american express', 'card_bill', 1), ('credit card payment', 'card_bill', 1);
