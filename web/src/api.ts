export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) { window.location.href = '/'; throw new ApiError(401, 'Signed out'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string })?.error ?? `HTTP ${res.status}`);
  return data as T;
}

export const api = {
  get: <T,>(path: string) => request<T>('GET', path),
  post: <T,>(path: string, body: unknown) => request<T>('POST', path, body),
  del: <T,>(path: string) => request<T>('DELETE', path),
};

export interface Account { id: string; name: string; institution: string; type: string; balance: number | null; has_balance: number; updated_at: string }
export interface BudgetRow { category: string; limit: number; spent: number; remaining: number; pct: number }
export interface Tx {
  id: string; date: string; description: string; amount: number; category: string | null; account_id: string;
  pending: number; excluded?: number; exclude_reason?: string | null; kind?: string | null; installment_number: number | null; installment_total: number | null; account_name: string | null;
}
export interface Debt {
  id: string; lender: string | null; name: string; kind: string; balance: number; monthly_payment: number; payments_left: number | null; rate: number | null; note: string | null;
  account_id: string | null; live: boolean; rateAssumed: boolean;
}
export interface SpendGroup { name: string; words: string[]; categories: string[]; fixed: boolean }
export interface PlanSettings {
  strategy: 'avalanche' | 'snowball'; extra: number; boosts: { month: string; amount: number; label?: string }[]; includeMortgage: boolean;
  goal: string; cuts: { text: string; save: number }[]; milestones: { when: string; text: string }[];
}
export interface Settings {
  monthStartDay: number; language: 'en' | 'he'; householdName: string; overdraftRate: number | null; countUnexplainedBills: boolean | null;
  groups: SpendGroup[]; plan: PlanSettings; demo: boolean; chat: boolean;
}
export interface PayoffRun { debtFree: string | null; months: number | null; totalInterest: number; order: { id: string; name: string; month: string }[]; stuck: string[]; timeline: { month: string; total: number }[] }
export interface Payoff {
  debts: Debt[]; total: number; extra: number; strategy: 'avalanche' | 'snowball'; settings: PlanSettings;
  usual: { income: number; spent: number; result: number; months: number } | null;
  warnings: { code: 'losing' | 'extra_too_big' | 'no_rate' | 'assumed_overdraft_rate'; amount?: number; names?: string[] }[];
  plan: PayoffRun; baseline: PayoffRun; interestSaved: number | null; monthsSaved: number | null; otherStrategy: { debtFree: string | null; totalInterest: number };
}
export interface FamilyMonth { month: string; in: number; out: number; partial: boolean }
export interface FamilyData {
  months: FamilyMonth[]; lastFull: FamilyMonth | null; thisMonth: FamilyMonth; monthsUsed: number; avgIn: number; avgOut: number;
  groups: { name: string; monthly: number }[];
  weekly: { weeks: { start: string; total: number; partial: boolean }[]; before: number; recent: number; saved: number; savedSince: string; groups: { name: string; before: number; recent: number; saved: number }[] } | null;
  plan: Pick<PlanSettings, 'goal' | 'cuts' | 'milestones'>;
}
export interface Overview {
  month: string; accounts: Account[]; demo: boolean;
  totals: { bank: number; debt: number; overdraft: number; debtMonthly: number; net: number; spent: number; income: number; txnCount: number; budgetTotal: number; budgetSpent: number; budgetRemaining: number };
  pace: { dayOfMonth: number; daysInMonth: number; fraction: number; daysLeft: number };
  budgets: BudgetRow[]; unbudgeted: { category: string; spent: number }[]; debts: Debt[];
  topCategories: { category: string; spent: number }[]; recent: Tx[];
  snapshots: { date: string; bank_total: number; debt_total: number; net: number }[];
  sync: { finished_at: string; status: string; accounts_count: number; txn_count: number; providers_ok: string | null; providers_failed: string | null } | null;
}
export interface ProviderHealth { provider: string; name: string; last_ok: string | null; last_fail: string | null; fails: number; last_error: string | null; paused: boolean }
export interface Trends {
  month: string; prevMonth: string;
  months: { month: string; spent: number; income: number; n: number }[];
  compare: { category: string; now: number; prev: number; diff: number }[];
}
export interface SaveIdeas {
  movers: { category: string; spent: number; usual: number; diff: number }[];
  savers: { category: string; spent: number; usual: number; diff: number }[];
  habits: { description: string; n: number; total: number; avg_amt: number }[];
  small: { n: number; total: number };
  subscriptions: { count: number; monthly: number; annual: number; top: { description: string; months: number; avg_amt: number }[] };
}
export interface Income {
  thisMonth: number; count: number; average: number; reliable: number;
  byMonth: { month: string; total: number }[];
  sources: { description: string; n: number; avg_amt: number; last_seen: string; total: number; reliable: boolean }[];
}
export interface DayPattern {
  days: { dow: number; name: string; spent: number; n: number; vsAverage: number; share: number }[];
  total: number; average: number; worst: { name: string; spent: number }; best: { name: string; spent: number };
}
export interface OneThing { best: { title: string; detail: string; annual: number } | null; alternatives: { title: string; detail: string; annual: number }[] }
export interface Afford { amount: number; verdict: 'yes' | 'tight' | 'no'; reason: string; budgetLeft: number; committedTotal: number; daysLeft: number; bank: number }
export interface ReviewQ { key: string; why: string; n: number; total: number; avg: number; last_seen: string }
export interface Simple { hasBudget: boolean; perDay: number; left: number; spent: number; limit: number; daysLeft: number; monthEnd: string; due: { description: string; amount: number; date: string }[]; dueTotal: number }
export interface Accuracy {
  counting: boolean;
  billsTotal: number; billsExplained: number; unexplainedAmount: number; transfersPaired: number;
  unexplained: { id: string; date: string; description: string; amount: number }[];
}
export interface InstallmentPlan {
  maaser?: boolean;
  description: string; account: string | null; paid: number; total: number; remaining: number;
  installment: number; remainingAmount: number; lastCharge: string; nextCharge: string | null;
}
export interface Installments {
  plans: InstallmentPlan[]; monthlyCommitment: number; totalRemaining: number;
  maaser: { plans: InstallmentPlan[]; monthlyCommitment: number; totalRemaining: number; givenThisMonth: number; monthlyAverage: number };
}

// ---- cash flow, wealth, planning, organisation ----
export interface CashEvent { date: string; accountId: string; name: string; amount: number; kind: 'income' | 'fixed' | 'card_bill' | 'planned' }
export interface Cashflow {
  asOf: string; horizonEnd: string; startBalance: number; dailyDrift: number;
  points: { date: string; balance: number }[]; events: CashEvent[];
  lowest: { date: string; balance: number }; firstNegative: { date: string; balance: number } | null; endOfMonth: number | null;
  accounts: { id: string; name: string; start: number; end: number; lowest: { date: string; amount: number } }[];
}
export interface FixedItem { description: string; account: string; category: string | null; expected: number; day: number; months: number; paid: boolean; paidAmount: number | null; paidDate: string | null; dueDate: string; overdue: boolean }
export interface Fixed { month: string; items: FixedItem[]; income: FixedItem[]; totals: { expected: number; paid: number; remaining: number; incomeExpected: number; incomeReceived: number } }
export interface Asset { id: number; name: string; type: string; provider: string | null; owner: string | null; value: number; currency: string; monthly_deposit: number | null; management_fee: string | null; liquid_date: string | null; track: string | null; notes: string | null }
export interface Holding { id: number; symbol: string; name: string | null; quantity: number; buy_price: number | null; buy_date: string | null; currency: string; manual_price: number | null; broker: string | null; price: number; priceCurrency: string; valueIls: number; costIls: number | null; gain: number | null; gainPct: number | null; live: boolean }
export interface NetWorth {
  totals: { assets: number; liabilities: number; netWorth: number; liquid: number }; byType: Record<string, number>;
  banks: { id: string; name: string; balance: number }[]; assets: Asset[]; debts: { id: string; name: string; lender: string; kind: string; balance: number }[];
  holdings: Holding[]; history: { date: string; netWorth: number }[];
}
export interface Investments { holdings: Holding[]; total: number; cost: number; usdRate: number; gain: number | null }
export interface Policy { id: number; name: string; type: string | null; provider: string | null; premium_monthly: number | null; match_pattern: string | null; coverage: string | null; renewal_date: string | null; notes: string | null; actualYear: number | null; charges: number; lastCharge: string | null; daysToRenewal: number | null }
export interface Alert { id: string; severity: 'info' | 'warning' | 'critical'; title: string; message: string; link: string }
export interface Plan { month: string; income: number; projectedSpend: number; fixedExpected: number; projectedVariable: number; gap: number; isTight: boolean; cuts: { category: string; spent: number; projected: number; typical: number; suggestedCut: number }[] }
export interface Fund { id: number; name: string; monthly_target: number; balance: number; goal_amount: number | null; goal_date: string | null; notes: string | null; remaining: number | null; monthsToGoal: number | null; onTrack: boolean | null }
export interface Savings { funds: Fund[]; capacity: { income: number; spent: number; monthly: number; targets: number; unallocated: number; months: number } }
export interface CategoryRow { category: string; n: number; spend: number; thisMonth: number; budget: number | null }
export interface Categories { categories: CategoryRow[]; rules: { id: number; pattern: string; category: string }[] }
export interface EventTag { id: number; name: string; color: string | null; start_date: string | null; end_date: string | null; budget: number | null; notes: string | null; n: number; spent: number }
export interface Business { id: number; name: string; color: string | null; n: number; income: number; expenses: number; net: number }
export interface Member { id: number; name: string; color: string | null }
export interface MembersData { members: Member[]; accounts: { account_id: string; member_id: number }[]; byMember: { member_id: number | null; spent: number; income: number }[] }
