import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, type FamilyData, type Payoff } from '../api';
import { calendarMonth, day, money, signed } from '../format';
import { span, tr } from '../i18n';
import { warningText } from '../pages/Plan';

/** The first question: is what comes in covering what goes out? */
export function LosingMoney({ f }: { f: FamilyData }) {
  const usual = f.avgIn - f.avgOut;
  const known = f.monthsUsed > 0;
  const Gap = ({ label, m }: { label: string; m: { in: number; out: number } | null }) => m && (
    <div><div className="text-xs text-fg-muted">{label}</div>
      <div className={`num text-lg font-bold ${m.in - m.out < 0 ? 'text-negative' : 'text-positive'}`}>{signed(m.in - m.out)}</div>
      <div className="text-xs text-fg-subtle">{tr('in {a} · out {b}', { a: money(m.in), b: money(m.out) })}</div></div>
  );
  return (
    <section className={`card ${known ? (usual < 0 ? 'border-negative/40' : 'border-positive/40') : ''}`}>
      <h2 className="text-sm font-semibold text-fg-muted">{tr('Are we still losing money each month?')}</h2>
      <p className={`mt-1 text-xl font-bold ${known ? (usual < 0 ? 'text-negative' : 'text-positive') : ''}`}>
        {!known ? tr('Not enough history to say yet.') : usual < 0 ? tr('Yes. A usual month loses {x}.', { x: money(-usual) }) : tr('No. A usual month leaves {x}.', { x: money(usual) })}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Gap label={tr('Last full month')} m={f.lastFull} /><Gap label={tr('This month so far')} m={f.thisMonth} />
        {known && <Gap label={tr('Average, last {n} months', { n: f.monthsUsed })} m={{ in: f.avgIn, out: f.avgOut }} />}
      </div>
    </section>
  );
}

/** The second question: when is it over? */
export function DebtFreeCard() {
  const q = useQuery({ queryKey: ['payoff', null, null], queryFn: () => api.get<Payoff>('/payoff') });
  if (!q.data) return null;
  const p = q.data;
  const serious = p.warnings.find(w => w.code === 'losing' || w.code === 'extra_too_big');
  return (
    <section className="flex flex-col rounded-2xl p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg, var(--chart-6), var(--chart-1) 60%)' }}>
      <h2 className="text-sm font-medium opacity-90">{tr('Debt-free')}</h2>
      <p className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{p.total <= 0 ? tr('No debts. Well done.') : p.plan.debtFree ? calendarMonth(p.plan.debtFree) : tr('No date yet')}</p>
      {p.total > 0 && <p className="mt-1 text-sm opacity-90">{p.plan.months !== null ? tr('in {t}, if the plan holds', { t: span(p.plan.months) }) : tr('The payments don’t cover the interest yet.')}</p>}
      {p.total > 0 && serious && <p className="mt-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">{warningText(serious)}</p>}
      <Link to="/plan" className="mt-auto pt-3 text-sm font-semibold underline underline-offset-4">{tr('See the plan')}</Link>
    </section>
  );
}

/** What newer habits kept in the account. */
export function Saved({ w }: { w: NonNullable<FamilyData['weekly']> }) {
  const good = w.saved >= 0;
  return (
    <section className="card">
      <h2 className="text-sm font-semibold text-fg-muted">{tr(good ? 'Money not spent since {d}' : 'More spent than usual since {d}', { d: day(w.savedSince) })}</h2>
      <p className={`num mt-1 text-2xl font-bold ${good ? 'text-positive' : 'text-negative'}`}>{money(Math.abs(w.saved))}</p>
      <p className="mt-1 text-sm text-fg-muted">{tr('Day-to-day spending: {a} a week in the last 2 weeks, {b} before.', { a: money(w.recent), b: money(w.before) })}</p>
      <Link to="/family" className="mt-2 inline-block text-sm font-medium text-primary hover:underline">{tr('See it week by week')}</Link>
    </section>
  );
}
