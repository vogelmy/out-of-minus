/** Everything a household can change, with the defaults a new install starts from. Stored one key per row. */
import { monthColumnSql, setStartDay } from "./cycle";
import type { Boost, Strategy } from "./payoff";

export interface SpendGroup { name: string; words: string[]; categories: string[]; fixed: boolean }
export interface PlanSettings {
  strategy: Strategy; extra: number; boosts: Boost[]; includeMortgage: boolean;
  goal: string; cuts: { text: string; save: number }[]; milestones: { when: string; text: string }[];
}
export interface Settings {
  monthStartDay: number; language: "en" | "he"; householdName: string;
  overdraftRate: number | null;
  /** null = decide automatically: count card bills only while no card is connected */
  countUnexplainedBills: boolean | null;
  groups: SpendGroup[]; plan: PlanSettings;
}

export const DEFAULT_GROUPS: SpendGroup[] = [
  { name: "Mortgage and rent", words: ["משכנתא", "שכר דירה", "שכירות", "mortgage", "rent -"], categories: ["Rent & Housing"], fixed: true },
  { name: "Loan repayments", words: ["פירעון הלוואה", "פרעון הלוואה", "הלוואה", "loan repayment"], categories: ["Loan & Mortgage"], fixed: true },
  { name: "Bank interest and fees", words: ["ריבית", "עמלת", "עמלה", "bank fee"], categories: ["Bank fees"], fixed: true },
  { name: "Insurance", words: ["ביטוח"], categories: ["Insurance"], fixed: true },
  { name: "Municipality, water, electricity", words: ["ארנונה", "חברת החשמל"], categories: ["Municipality & Gov", "Fuel & Utilities", "Energy", "Utilities"], fixed: true },
  { name: "Giving", words: ["צדקה", "תרומה"], categories: ["Charity", "Institutions"], fixed: true },
  { name: "Food and groceries", words: [], categories: ["Food & Drink", "Groceries"], fixed: false },
  { name: "Eating out and deliveries", words: ["wolt", "תן ביס", "10bis"], categories: ["Restaurants", "Restaurants & Cafes", "Fast Food"], fixed: false },
  { name: "Children and education", words: [], categories: ["Kids", "Education"], fixed: false },
  { name: "Clothes", words: [], categories: ["Clothing"], fixed: false },
  { name: "Phone, internet, computers", words: [], categories: ["Telecom", "Telecom & Computers", "Computers", "Electronics"], fixed: false },
  { name: "Health and pharmacy", words: [], categories: ["Health", "Pharmacy", "Personal Care"], fixed: false },
  { name: "Home", words: [], categories: ["Home & Furniture", "Home Decor", "Department Stores", "Office Supplies"], fixed: false },
  { name: "Car and transport", words: [], categories: ["Transport", "Car & Transport"], fixed: false },
  { name: "Leisure and travel", words: [], categories: ["Leisure", "Leisure & Sport", "Travel", "Books & Print", "Lottery"], fixed: false },
  { name: "Cash", words: ["כספומט", "משיכת מזומן", "atm"], categories: [], fixed: false },
  { name: "Transfers to people", words: ["העברה", "paybox", "ביט"], categories: ["Transfers"], fixed: false },
];

export const DEFAULTS: Settings = {
  monthStartDay: 1, language: "en", householdName: "", overdraftRate: null, countUnexplainedBills: null,
  groups: DEFAULT_GROUPS,
  plan: { strategy: "avalanche", extra: 0, boosts: [], includeMortgage: false, goal: "", cuts: [], milestones: [] },
};
/** Used only until the household types its own overdraft rate in; the app always says so. */
export const ASSUMED_OVERDRAFT_RATE = 0.1;

export async function loadSettings(db: D1Database): Promise<Settings> {
  const rows = ((await db.prepare(`SELECT key, value FROM settings WHERE key LIKE 'app.%'`).all()).results ?? []) as any[];
  const out: any = structuredClone(DEFAULTS);
  for (const r of rows) {
    const key = String(r.key).slice(4);
    if (!(key in DEFAULTS)) continue;
    try { out[key] = JSON.parse(r.value); } catch { /* a damaged value falls back to the default */ }
  }
  out.plan = { ...DEFAULTS.plan, ...out.plan };
  setStartDay(out.monthStartDay);
  return out;
}

const text = (v: unknown, n = 120) => String(v ?? "").trim().slice(0, n);
const num = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const list = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);

const CLEAN: { [K in keyof Settings]: (v: any) => Settings[K] } = {
  monthStartDay: (v) => Math.floor(num(v, 1, 28, 1)),
  language: (v) => (v === "he" ? "he" : "en"),
  householdName: (v) => text(v, 60),
  overdraftRate: (v) => (v === null || v === "" ? null : num(v, 0, 1)),
  countUnexplainedBills: (v) => (v === null ? null : v === true),
  groups: (v) => list(v, 40).map((g) => ({
    name: text(g?.name, 60), fixed: g?.fixed === true,
    words: list(g?.words, 40).map((w) => text(w, 60)).filter(Boolean), categories: list(g?.categories, 40).map((c) => text(c, 60)).filter(Boolean),
  })).filter((g) => g.name),
  plan: (v) => ({
    strategy: v?.strategy === "snowball" ? "snowball" : "avalanche", extra: num(v?.extra, 0, 1e6), includeMortgage: v?.includeMortgage === true,
    goal: text(v?.goal, 300),
    boosts: list(v?.boosts, 40).filter((b) => /^\d{4}-\d{2}$/.test(b?.month) && Number(b?.amount) > 0).map((b) => ({ month: b.month, amount: num(b.amount, 0, 1e7), label: text(b.label, 80) })),
    cuts: list(v?.cuts, 40).map((c) => ({ text: text(c?.text, 160), save: num(c?.save, 0, 1e6) })).filter((c) => c.text),
    milestones: list(v?.milestones, 40).map((m) => ({ when: text(m?.when, 40), text: text(m?.text, 160) })).filter((m) => m.text),
  }),
};

/** Saves the keys that were sent, ignoring unknown ones. Changing the start day refiles every transaction. */
export async function saveSettings(db: D1Database, patch: Record<string, unknown>): Promise<Settings> {
  const before = await loadSettings(db);
  const stmts: D1PreparedStatement[] = [];
  for (const key of Object.keys(CLEAN) as (keyof Settings)[]) {
    if (!(key in patch)) continue;
    const merged = key === "plan" ? { ...before.plan, ...(patch.plan as object) } : patch[key];
    stmts.push(db.prepare(`INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .bind(`app.${key}`, JSON.stringify(CLEAN[key](merged as any))));
  }
  if ("monthStartDay" in patch) {
    const start = CLEAN.monthStartDay(patch.monthStartDay);
    if (start !== before.monthStartDay) stmts.push(db.prepare(monthColumnSql(start)));
  }
  if (stmts.length) await db.batch(stmts);
  return loadSettings(db);
}
