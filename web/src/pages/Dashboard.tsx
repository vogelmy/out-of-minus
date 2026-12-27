import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Landmark, PiggyBank, ReceiptText, Wallet } from 'lucide-react';
import { api, type DayPattern, type FamilyData, type OneThing, type Overview, type Simple } from '../api';
import { day, money } from '../format';
import { tr } from '../i18n';
import { useMonth } from '../state';
import { Empty, ErrorBox, Loading, Money, PageTitle, Progress, Stat } from '@/components/ui';
import { categoryIcon } from '@/lib/visuals';
import { DebtFreeCard, LosingMoney, Saved } from '@/components/Answers';
import { ConnectionHealth } from '../components/ConnectionHealth';

export default function Dashboard() {
  const { month } = useMonth();
  const ov = useQuery({ queryKey: ['overview', month], queryFn: () => api.get<Overview>(`/overview?month=${month}`) });
  const simple = useQuery({ queryKey: ['simple'], queryFn: () => api.get<Simple>('/simple') });
  const one = useQuery({ queryKey: ['one-thing', month], queryFn: () => api.get<OneThing>(`/one-thing?month=${month}`) });
  const days = useQuery({ queryKey: ['days', month], queryFn: () => api.get<DayPattern>(`/days?month=${month}`) });
  const fam = useQuery({ queryKey: ['family'], queryFn: () => api.get<FamilyData>('/family') });

  if (ov.isLoading) return <Loading />;
  if (ov.error || !ov.data) return <ErrorBox error={ov.error} />;
  const o = ov.data;
  const t = o.totals;
  const over = o.budgets.filter(b => b.pct > 100).length;
  if (o.accounts.length === 0 && o.recent.length === 0 && o.debts.length === 0) {
    return (
      <>
        <PageTitle title={tr('Home')} />
        <section className="card mx-auto max-w-xl py-8">
          <h2 className="text-lg font-bold">{tr('Welcome. Let’s get your first numbers in.')}</h2>
          <ol className="mt-4 list-decimal space-y-3 ps-5 text-sm">
            <li><Link className="font-medium text-primary hover:underline" to="/settings">{tr('Choose the day your month starts in Settings.')}</Link></li>
            <li>{tr('Connect a bank or card: run "npm run bank", then "npm run sync".')}</li>
            <li><Link className="font-medium text-primary hover:underline" to="/plan">{tr('Add your loans on the Debt-free plan page.')}</Link></li>
          </ol>
        </section>
      </>
    );
  }
  const history = o.snapshots.map(s => ({ date: s.date, net: s.net }));

  return (
    <>
      <PageTitle title={tr('Home')} sub={o.sync ? tr('Last synced {d} · {n} accounts', { d: day(o.sync.finished_at), n: o.sync.accounts_count }) : undefined} />

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">{fam.data ? <LosingMoney f={fam.data} /> : <div className="card h-40" />}</div>
        <DebtFreeCard />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat index={0} icon={Wallet} label={tr('You can spend today')} value={simple.data?.hasBudget ? Math.max(0, simple.data.perDay) : '—'}
          tone={!simple.data?.hasBudget ? undefined : simple.data.perDay <= 0 ? 'bad' : 'good'} hint={simple.data?.hasBudget ? tr('{n} days left in the month', { n: simple.data.daysLeft }) : <Link className="text-primary hover:underline" to="/budget">{tr('Set a budget')}</Link>} />
        <Stat index={1} icon={PiggyBank} label={tr('Budget left')} value={t.budgetRemaining} hint={tr('{a} of {b} spent', { a: money(t.budgetSpent), b: money(t.budgetTotal) })} tone={t.budgetRemaining < 0 ? 'bad' : undefined} />
        <Stat index={2} icon={Landmark} label={tr('In the bank')} value={t.bank} tone={t.bank < 0 ? 'bad' : undefined} hint={tr('Debt {x}', { x: money(t.debt + t.overdraft) })} />
        <Stat index={3} icon={ReceiptText} label={tr('Spent this month')} value={t.spent} hint={over > 0 ? tr('{n} over budget', { n: over }) : o.budgets.length ? tr('All within budget') : undefined} tone={over > 0 ? 'warn' : undefined} />
      </div>

      {fam.data?.weekly && <div className="mt-4"><Saved w={fam.data.weekly} /></div>}
      <ConnectionHealth />

      {one.data?.best && (
        <div className="card mt-4 border-primary/25 bg-primary/5">
          <div className="text-xs font-semibold uppercase tracking-wide text-primary">{tr('The one thing this week')}</div>
          <div className="mt-1 text-lg font-bold">{one.data.best.title}</div>
          <p className="mt-0.5 text-sm text-fg-muted">{one.data.best.detail}</p>
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="card-title">{tr('Net position over time')}</h2>
          {history.length < 2 ? <Empty>{tr('Not enough history yet.')}</Empty> : (
            <div className="h-56" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history} margin={{ left: 0, right: 8, top: 8 }}>
                  <defs><linearGradient id="net" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient></defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={d => day(d)} minTickGap={48} />
                  <YAxis width={64} tickFormatter={v => `${Math.round(v / 1000)}k`} />
                  <RTooltip formatter={(v) => money(Number(v))} labelFormatter={d => day(d as string)} />
                  <Area type="monotone" isAnimationActive={false} baseValue="dataMin" dataKey="net" stroke="var(--chart-1)" strokeWidth={2.5} fill="url(#net)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">{tr('Spending by weekday')}</h2>
          {days.data ? (
            <ul className="mt-2 space-y-2">
              {days.data.days.map(d => (
                <li key={d.dow} className="flex items-center gap-3 text-sm">
                  <span className="w-20 shrink-0 text-fg-subtle">{tr(d.name)}</span>
                  <Progress value={d.spent} max={Math.max(...days.data!.days.map(x => x.spent))} status={d.name === days.data!.worst?.name ? 'over' : undefined} />
                  <Money value={d.spent} className="w-20 text-end text-xs" />
                </li>
              ))}
            </ul>
          ) : <Loading />}
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="card-title">{tr('Budgets closest to the limit')}</h2>
          {o.budgets.length === 0 && <p className="py-4 text-sm text-fg-subtle">{tr('No budgets yet.')} <Link className="text-primary hover:underline" to="/budget">{tr('Set a budget')}</Link></p>}
          <ul className="mt-2 space-y-3">
            {[...o.budgets].sort((a, b) => b.pct - a.pct).slice(0, 6).map(b => {
              const Icon = categoryIcon(b.category);
              return (
                <li key={b.category}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><Icon className="h-4 w-4 text-fg-subtle" />{tr(b.category)}</span>
                    <span className="num text-xs text-fg-subtle">{money(b.spent)} / {money(b.limit)}</span>
                  </div>
                  <Progress value={b.spent} max={b.limit} status={b.pct > 100 ? 'over' : b.pct > 85 ? 'warning' : undefined} />
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card">
          <h2 className="card-title">{tr('Recent transactions')}</h2>
          <ul className="mt-1 divide-y">
            {o.recent.slice(0, 8).map(r => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0"><div className="truncate font-medium">{r.description}</div><div className="text-xs text-fg-subtle">{day(r.date)} · {tr(r.category ?? 'Uncategorized')}</div></div>
                <Money value={r.amount} colored cents />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
