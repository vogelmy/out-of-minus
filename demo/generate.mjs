/**
 * The demo family: Alex and Sam, two children, and every number invented. The dates follow today, so the demo always
 * looks current; the random numbers have a fixed seed, so it is the same family each time.
 *
 * Their story: for months more went out than came in. Then they started to look at it together, and it turned.
 */
export function demoSql(realNow = new Date()) {
  let seed = 20260825;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const between = (lo, hi) => lo + rnd() * (hi - lo);
  const money = (lo, hi) => Math.round(between(lo, hi) * 100) / 100;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
  const out = [];
  const insert = (table, cols, list) => {
    for (let i = 0; i < list.length; i += 60) out.push(`INSERT INTO ${table} (${cols.join(",")}) VALUES\n${list.slice(i, i + 60).map((r) => `(${r.map(q).join(",")})`).join(",\n")};`);
  };

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(realNow);
  const [Y, M] = today.split("-").map(Number);
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const plusDays = (n) => iso(Date.parse(today) + n * 86400000);
  const plusMonths = (n, d = 15) => iso(Date.UTC(Y, M - 1 + n, d));
  const stamp = realNow.toISOString();

  const CUR = "demo-bank-4471", SAV = "demo-bank-8802", BLUE = "demo-card-1042", BLUE2 = "demo-card-7719", TRAVEL = "demo-card-3355", US = "demo-us-card-6010";
  const CARDS = [BLUE, BLUE, BLUE2, BLUE2, TRAVEL];
  insert("accounts", ["id", "name", "institution", "type", "balance", "has_balance", "updated_at"], [
    [CUR, "Family account 4471", "Northbank", "Bank", -8640, 1, stamp], [SAV, "Holiday savings 8802", "Northbank", "Bank", 2350, 1, stamp],
    [BLUE, "Blue Card 1042", "Blue Card", "Credit Card", null, 0, stamp], [BLUE2, "Blue Card 7719", "Blue Card", "Credit Card", null, 0, stamp], [TRAVEL, "Travel Card 3355", "Travel Card", "Credit Card", null, 0, stamp],
    [US, "Harbor Rewards 6010 (USD)", "Harbor Bank (US)", "Credit Card", -5220, 1, stamp],
  ]);

  // name, category, smallest, largest, times a month
  const SHOPS = [
    ["Greenfield Market", "Groceries", 140, 420, 7], ["City Supermarket", "Groceries", 90, 340, 4], ["Corner Grocer", "Food & Drink", 25, 110, 5], ["Bakery on Main", "Food & Drink", 18, 60, 5],
    ["Beans & Brew", "Food & Drink", 14, 38, 8], ["The Olive Table", "Restaurants", 130, 330, 2], ["Noodle Bar delivery", "Fast Food", 70, 150, 4], ["Metro Transit", "Transport", 12, 50, 6],
    ["Fuel Stop 24", "Transport", 190, 320, 3], ["Northside Pharmacy", "Pharmacy", 35, 160, 2], ["Family Clinic", "Health", 90, 280, 1], ["Bright Kids Supplies", "Kids", 40, 210, 2],
    ["Hardware & Home", "Home & Furniture", 60, 420, 1], ["Layers Clothing", "Clothing", 90, 380, 2], ["PagePoint Books", "Books & Print", 35, 110, 1], ["ScreenTime Cinema", "Leisure & Sport", 70, 160, 1], ["TechWorld", "Electronics", 80, 460, 1],
  ];
  // name, category, amount, day, account
  const MONTHLY = [
    ["Rent - Hillcrest Homes", "Rent & Housing", 5600, 1, CUR], ["Northbank loan repayment", "Loan & Mortgage", 1340, 10, CUR], ["Car loan repayment", "Loan & Mortgage", 865, 12, CUR],
    ["Overdraft interest", "Bank fees", 74, 2, CUR], ["City Municipality", "Municipality & Gov", 465, 8, CUR], ["Power & Water Co", "Fuel & Utilities", 510, 15, CUR],
    ["Bright Kids Nursery", "Education", 1950, 3, CUR], ["Helping Hands Fund", "Charity", 360, 5, BLUE], ["Guardian Home Insurance", "Insurance", 96, 6, BLUE], ["LifeCover Policy", "Insurance", 238, 7, BLUE],
    ["FibreNet Internet", "Telecom", 119, 9, BLUE2], ["MobileOne family plan", "Telecom", 135, 11, BLUE2], ["Streamly Video", "Leisure & Sport", 54.9, 13, BLUE2], ["Tunewave Music", "Leisure & Sport", 32.9, 14, BLUE2],
    ["CloudDrive Storage", "Computers", 11.9, 16, TRAVEL], ["Summit Gym", "Leisure & Sport", 189, 4, TRAVEL],
  ];

  const rows = [];
  const add = (date, account, description, amount, category, x = {}) => {
    if (date > today) return null;
    const r = { id: `demo-${rows.length}`, account, date, description, amount: Math.round(amount * 100) / 100, category, n: null, total: null, excluded: 0, reason: null, kind: null, match: null, pending: 0, ...x };
    rows.push(r);
    return r;
  };
  for (let back = 11; back >= 0; back--) {
    const last = new Date(Date.UTC(Y, M - back, 0)).getUTCDate();
    const day = (d) => iso(Date.UTC(Y, M - 1 - back, Math.min(d, last)));
    // three months ago they started to look at it together
    const habit = back >= 4 ? 1.16 : back === 3 ? 0.98 : back === 2 ? 0.86 : 0.78;

    add(day(1), CUR, "Meridian Labs salary", money(12650, 12750), "Income");
    add(day(9), CUR, "Northgate Studio salary", money(8850, 8950), "Income");
    add(day(20), CUR, "Child allowance", 342, "Income");
    if (back % 4 === 1) add(day(17), CUR, "Freelance invoice", money(1500, 2600), "Income");
    for (const [name, cat, amount, d, acct] of MONTHLY) {
      if (name === "Summit Gym" && back < 3) continue; // one of the things they cut
      add(day(d), acct, name, -amount * (cat === "Fuel & Utilities" ? between(0.93, 1.07) : 1), cat);
    }
    const move = money(250, 450);
    const a = add(day(6), CUR, "To holiday savings", -move, "Transfers"), b = add(day(6), SAV, "From family account", move, "Transfers");
    if (a && b) for (const [x, y] of [[a, b], [b, a]]) Object.assign(x, { excluded: 1, reason: "paired_transfer", kind: "transfer", match: y.id });

    for (const [name, cat, lo, hi, per] of SHOPS) {
      const out_ = /Restaurants|Fast Food|Clothing|Electronics/.test(cat);
      const times = Math.max(0, Math.round(per * between(0.75, 1.25) * (out_ && back < 3 ? habit * 0.75 : habit)));
      for (let i = 0; i < times; i++) {
        const d = day(1 + Math.floor(rnd() * last));
        add(d, pick(CARDS), name, -money(lo, hi), cat, { pending: d >= plusDays(-1) ? 1 : 0 });
      }
    }
    add(day(12), BLUE, "TechWorld laptop", -289, "Electronics", { n: 12 - back, total: 18 });
    add(day(14), BLUE2, "Synagogue building fund", -150, "Charity", { n: 12 - back, total: 24 });
    if (back % 3 === 2) add(day(18), US, "Harbor Books & Gifts", -money(120, 260), "Books & Print", { memo: "USD" });
    if ([9, 6, 4].includes(back)) add(day(22), pick(CARDS), { 9: "Dentist", 6: "Family holiday deposit", 4: "Car service" }[back], -money(1300, 2400), { 9: "Health", 6: "Travel", 4: "Transport" }[back]);
  }
  add(plusDays(-6), BLUE, "Greenfield Market", -186.4, "Groceries"); add(plusDays(-6), BLUE, "Greenfield Market", -186.4, "Groceries"); // a double charge to find
  for (const [d, a] of [[-70, 180], [-41, 220], [-12, 195]]) add(plusDays(d), CUR, "Standing order 88120", -a, "Uncategorized"); // something for the Review page

  // each card bill is last month's charges on that company's cards
  const links = [];
  for (let back = 10; back >= 0; back--) {
    const prev = plusMonths(-back - 1).slice(0, 7);
    for (const [name, cards] of [["Blue Card bill", [BLUE, BLUE2]], ["Travel Card bill", [TRAVEL]]]) {
      const total = Math.round(rows.filter((r) => cards.includes(r.account) && r.date.startsWith(prev)).reduce((s, r) => s - r.amount, 0) * 100) / 100;
      const r = total > 0 && add(plusMonths(-back, 10), CUR, name, -total, "Uncategorized", { excluded: 1, reason: "card_bill", kind: "card_payment" });
      if (r) links.push([r.id, cards.join(","), "statement", total, total, stamp]);
    }
  }
  insert("transactions", ["id", "account_id", "date", "month", "description", "amount", "category", "pending", "installment_number", "installment_total", "excluded", "exclude_reason", "kind", "matched_txn_id"],
    rows.map((r) => [r.id, r.account, r.date, r.date.slice(0, 7), r.description, r.amount, r.category, r.pending, r.n, r.total, r.excluded, r.reason, r.kind, r.match]));
  insert("recon_links", ["bank_txn_id", "card_account_ids", "method", "bill", "explained_amount", "checked_at"], links);

  insert("budgets", ["category", "monthly_limit", "sort_order"], [
    ["Groceries", 2700], ["Food & Drink", 650], ["Restaurants", 350], ["Fast Food", 300], ["Transport", 850], ["Pharmacy", 180], ["Health", 250], ["Kids", 250], ["Clothing", 350], ["Home & Furniture", 300],
    ["Books & Print", 100], ["Leisure & Sport", 220], ["Electronics", 450], ["Telecom", 260],
  ].map((b, i) => [...b, i + 1]));

  insert("debts", ["id", "lender", "name", "kind", "balance", "monthly_payment", "payments_left", "rate", "account_id", "note", "sort_order", "updated_at"], [
    ["demo-debt-us", "Harbor Bank (US)", "Harbor Rewards card", "card", 5220, 190, null, 0.219, US, null, 1, stamp],
    ["demo-debt-loan", "Northbank", "Bank loan", "loan", 43700, 1340, 37, 0.081, null, null, 2, stamp],
    ["demo-debt-car", "Northbank", "Car loan", "loan", 21900, 865, 27, 0.056, null, null, 3, stamp],
    ["demo-debt-family", "Aunt Dina", "Loan from the family", "family", 9000, 300, 30, 0, null, "No interest, no rush", 4, stamp],
  ]);
  const setting = (k, v) => [`app.${k}`, JSON.stringify(v)];
  insert("settings", ["key", "value"], [
    setting("householdName", "Alex & Sam"), setting("overdraftRate", 0.118),
    setting("plan", {
      strategy: "avalanche", extra: 1200, includeMortgage: false, boosts: [{ month: plusMonths(4).slice(0, 7), amount: 3500, label: "Tax refund" }],
      goal: "Out of the overdraft first. Then every loan, one at a time.",
      cuts: [{ text: "The gym nobody went to", save: 189 }, { text: "Deliveries only on Thursdays", save: 320 }, { text: "One big shop a week with a list", save: 450 }],
      milestones: [{ when: "Spring", text: "The US card is gone" }, { when: "Summer", text: "The account stays above zero" }, { when: "Next year", text: "The bank loan is half its size" }],
    }),
  ]);
  const snaps = [];
  for (let i = 89; i >= 0; i--) {
    const bank = Math.round(-6290 - i * 41 + Math.sin(i / 4.8) * 900 + between(-150, 150)), debt = Math.round(79820 + i * 88);
    snaps.push(i === 0 ? [today, -6290, 79820, -86110] : [plusDays(-i), bank, debt, bank - debt]);
  }
  insert("snapshots", ["date", "bank_total", "debt_total", "net"], snaps);
  insert("sync_log", ["finished_at", "status", "accounts_count", "txn_count", "providers_ok"], [[new Date(realNow.getTime() - 7200000).toISOString(), "ok", 6, rows.length, "Northbank,Blue Card,Travel Card,Harbor Bank (US)"]]);
  insert("provider_health", ["provider", "last_ok", "fails", "last_error", "paused", "updated_at"], ["Northbank", "Blue Card", "Travel Card", "Harbor Bank (US)"].map((p) => [p, stamp, 0, null, 0, stamp]));

  insert("members", ["id", "name", "color"], [[1, "Alex", "#6366f1"], [2, "Sam", "#14b8a6"]]);
  insert("account_member", ["account_id", "member_id"], [[CUR, 1], [SAV, 1], [BLUE, 1], [BLUE2, 2], [TRAVEL, 2], [US, 1]]);
  insert("funds", ["name", "monthly_target", "balance", "goal_amount", "goal_date", "notes"], [["Emergency fund", 200, 1150, 6000, plusMonths(26), "One month of rent, to begin with"], ["Summer holiday", 300, 2350, 4500, plusMonths(8), null]]);
  insert("assets", ["name", "type", "provider", "owner", "value", "monthly_deposit", "management_fee", "liquid_date", "track", "updated_at"], [
    ["Pension - Alex", "pension", "Harmony", "Alex", 143000, 1500, "1% of deposits, 0.2% of balance", null, "By age", stamp], ["Pension - Sam", "pension", "Meridian", "Sam", 88000, 1050, "1% of deposits, 0.2% of balance", null, "By age", stamp],
    ["Study fund - Alex", "keren_hishtalmut", "Harmony", "Alex", 27400, 610, "0.7% of balance", plusMonths(19), "Index", stamp],
  ]);
  insert("holdings", ["symbol", "name", "quantity", "buy_price", "buy_date", "currency", "manual_price", "broker"], [["DEMO", "Example index fund", 6, 410, plusMonths(-14), "USD", 468, "Northbroker"]]);
  insert("policies", ["name", "type", "provider", "premium_monthly", "match_pattern", "coverage", "renewal_date"], [["Home insurance", "home", "Guardian", 96, "Guardian Home Insurance", "Contents", plusDays(41)], ["Life cover", "life", "LifeCover", 238, "LifeCover Policy", "1,000,000", plusDays(190)]]);
  insert("tags", ["id", "name", "color", "start_date", "end_date", "budget", "notes"], [[1, "Family holiday", "#ec4899", plusMonths(-6, 1), plusMonths(-5, 1), 3500, null]]);
  out.push("INSERT INTO txn_tags (txn_id, tag_id) SELECT id, 1 FROM transactions WHERE category = 'Travel';");
  insert("planned", ["name", "amount", "date", "category", "status"], [["New school bags", 380, plusDays(12), "Kids", "planned"], ["Car test", 420, plusDays(20), "Transport", "planned"]]);
  return out.join("\n");
}
