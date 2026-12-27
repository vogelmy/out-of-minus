import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { TriangleAlert } from 'lucide-react';
import { api, type Cashflow as CashflowData } from '../api';
import { day, money } from '../format';
import { Empty, ErrorBox, Loading, Money, PageTitle, Stat } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

const KIND: Record<string, string> = { income: 'Income', fixed: 'Fixed payment', card_bill: 'Card bill', planned: 'Planned' };

export default function Cashflow() {
  const q = useQuery({ queryKey: ['cashflow'], queryFn: () => api.get<CashflowData>('/cashflow') });
  const { save, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const byDate = new Map<string, typeof d.events>();
  for (const e of d.events) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);

  return (
    <>
      <PageTitle title="Cash flow" sub={`Projected balance of your bank accounts until ${day(d.horizonEnd)}`} />
      {d.firstNegative && (
        <div role="alert" className="card mb-4 flex items-start gap-3 border-rose-300 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/30">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-negative" />
          <div className="text-sm"><b>Combined balance goes negative around {day(d.firstNegative.date)}.</b> It bottoms out at {money(d.lowest.balance)} on {day(d.lowest.date)}.</div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat index={0} label="In the bank now" value={d.startBalance} />
        <Stat index={1} label="Lowest point" value={d.lowest.balance} hint={day(d.lowest.date)} tone={d.lowest.balance < 0 ? 'bad' : undefined} />
        <Stat index={2} label="End of month" value={d.endOfMonth ?? 0} />
        <Stat index={3} label="Everyday drift" value={`${money(d.dailyDrift * 30)} / month`} hint="Untracked cash and one-offs" />
      </div>

      <section className="card mt-4">
        <h2 className="card-title">Expected balance</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={d.points} margin={{ left: 0, right: 8, top: 8 }}>
              <defs><linearGradient id="cf" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-5)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--chart-5)" stopOpacity={0} />
              </linearGradient></defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="date" tickFormatter={day} minTickGap={40} />
              <YAxis width={60} tickFormatter={v => `${Math.round(v / 1000)}k`} />
              <ReferenceLine y={0} stroke="var(--chart-4)" strokeDasharray="5 4" />
              <RTooltip formatter={(v) => money(Number(v))} labelFormatter={l => day(l as string)} />
              <Area type="monotone" isAnimationActive={false} dataKey="balance" name="Balance" stroke="var(--chart-5)" strokeWidth={2.5} fill="url(#cf)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="card-title">What is coming</h2>
          {d.events.length === 0 ? <Empty>Nothing expected.</Empty> : (
            <ul className="divide-y text-sm">
              {[...byDate.entries()].map(([date, list]) => list.map((e, i) => (
                <li key={date + e.name + i} className="flex items-center gap-3 py-2.5">
                  <span className="w-14 shrink-0 text-xs text-fg-subtle">{i === 0 ? day(date) : ''}</span>
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{e.name}</div><div className="text-xs text-fg-subtle">{KIND[e.kind]}</div></div>
                  <Money value={e.amount} colored />
                </li>
              )))}
            </ul>
          )}
        </section>
        <div className="space-y-4">
          <section className="card">
            <h2 className="card-title">By account</h2>
            <ul className="mt-1 divide-y text-sm">
              {d.accounts.map(a => (
                <li key={a.id} className="py-2.5">
                  <div className="flex justify-between"><span className="font-medium">{a.name}</span><Money value={a.end} colored /></div>
                  <div className="text-xs text-fg-subtle">Now {money(a.start)} · lowest {money(a.lowest.amount)} on {day(a.lowest.date)}</div>
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h2 className="card-title">Plan a one-off expense</h2>
            <p className="mb-3 text-xs text-fg-subtle">It counts in the forecast until the charge shows up.</p>
            <QuickForm pending={pending} submitLabel="Add" fields={[
              { name: 'name', label: 'What', required: true, width: 'w-full' },
              { name: 'amount', label: 'Amount (₪)', type: 'number', required: true, width: 'w-28' },
              { name: 'date', label: 'Date', type: 'date', required: true, width: 'w-40' },
            ]} onSubmit={v => save('/crud/planned', { ...v, amount: Number(v.amount), status: 'planned' })} />
            <SaveError error={error} />
          </section>
        </div>
      </div>
    </>
  );
}
