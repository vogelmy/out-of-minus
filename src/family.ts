/**
 * The page to go through together: are we losing money, where it goes, what changed week by week, what we agreed.
 * The spending groups are the household's own (Settings), and so is the plan text.
 */
import { addDays, cycleKey, shiftMonth, today } from "./cycle";
import { ruleMatches } from "./categories";
import type { Env } from "./env";
import type { Settings, SpendGroup } from "./settings";

/** Short words such as ביט or atm must stand alone. First group whose words are in the description; then the first whose category matches. */
export function groupOf(groups: SpendGroup[], description: string, category: string | null): SpendGroup | null {
  return groups.find((g) => g.words.some((w) => ruleMatches(description, w, w.trim().length <= 3))) ?? groups.find((g) => g.categories.includes(category ?? "")) ?? null;
}

export async function getFamily(env: Env, settings: Settings) {
  const now = cycleKey();
  const months = Array.from({ length: 7 }, (_, i) => shiftMonth(now, i - 6));
  const rows = ((await env.DB.prepare(
    `SELECT date, month, description, amount, category FROM transactions WHERE excluded = 0 AND month >= ?1 AND month <= ?2`
  ).bind(months[0], now).all()).results ?? []) as { date: string; month: string; description: string; amount: number; category: string | null }[];

  const per = new Map(months.map((m) => [m, { month: m, in: 0, out: 0, partial: m === now, n: 0 }]));
  for (const r of rows) {
    const p = per.get(r.month)!;
    p.n++;
    if (r.amount > 0) p.in += r.amount; else p.out -= r.amount;
  }
  const finished = months.slice(0, 6).filter((m) => per.get(m)!.n > 0);
  const last3 = finished.slice(-3);
  const avg = (k: "in" | "out") => (last3.length ? last3.reduce((s, m) => s + per.get(m)![k], 0) / last3.length : 0);

  const groups = new Map<string, number>();
  for (const r of rows) {
    if (r.amount >= 0 || !last3.includes(r.month)) continue;
    const g = groupOf(settings.groups, r.description, r.category)?.name ?? "Other";
    groups.set(g, (groups.get(g) ?? 0) - r.amount / last3.length);
  }

  // Day-to-day spending week by week, Sunday to Saturday, without the fixed groups, so a change in habits shows quickly.
  const t = today();
  const weekday = new Date(`${t}T00:00:00Z`).getUTCDay();
  const starts = Array.from({ length: 14 }, (_, i) => addDays(t, -weekday - (13 - i) * 7));
  const daily = rows.filter((r) => r.amount < 0 && r.date >= starts[0]);
  const total = starts.map(() => 0);
  const byGroup = new Map<string, number[]>();
  for (const r of daily) {
    const g = groupOf(settings.groups, r.description, r.category);
    if (g?.fixed) continue;
    const i = starts.findIndex((s) => r.date >= s && r.date < addDays(s, 7));
    if (i < 0) continue;
    const name = g?.name ?? "Other";
    if (!byGroup.has(name)) byGroup.set(name, starts.map(() => 0));
    byGroup.get(name)![i] -= r.amount;
    total[i] -= r.amount;
  }
  const mean = (a: number[], from: number, to: number) => a.slice(from, to).reduce((x, y) => x + y, 0) / (to - from);
  // "before" needs a real history, or the first sync would look like a huge saving
  const enough = rows.some((r) => r.date < addDays(starts[1], 1));
  const kept = (a: number[]) => mean(a, 0, 11) * 2 - a[11] - a[12] + (mean(a, 0, 11) * (weekday + 1)) / 7 - a[13];
  const weekly = enough ? {
    weeks: starts.map((start, i) => ({ start, total: total[i], partial: i === 13 })),
    before: mean(total, 0, 11), recent: mean(total, 11, 13), saved: kept(total), savedSince: starts[11],
    groups: [...byGroup.entries()].map(([name, a]) => ({ name, before: mean(a, 0, 11), recent: mean(a, 11, 13), saved: kept(a) }))
      .filter((g) => g.before >= 40 || g.recent >= 40).sort((a, b) => b.saved - a.saved),
  } : null;

  const strip = (m: string) => { const { n: _n, ...rest } = per.get(m)!; return rest; };
  return {
    months: [...finished, now].map(strip), lastFull: finished.length ? strip(finished[finished.length - 1]) : null, thisMonth: strip(now),
    monthsUsed: last3.length, avgIn: avg("in"), avgOut: avg("out"),
    groups: [...groups.entries()].map(([name, monthly]) => ({ name, monthly })).sort((a, b) => b.monthly - a.monthly),
    weekly,
    plan: { goal: settings.plan.goal, cuts: settings.plan.cuts, milestones: settings.plan.milestones },
  };
}
