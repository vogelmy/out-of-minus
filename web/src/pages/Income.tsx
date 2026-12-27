import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { api, type Income as IncomeData } from '../api';
import { day, money, monthName, shortMonth } from '../format';
import { useMonth } from '../state';
import { ErrorBox, Loading, Money, PageTitle, Stat } from '@/components/ui';

export default function Income() {
  const { month } = useMonth();
  const q = useQuery({ queryKey: ['income', month], queryFn: () => api.get<IncomeData>(`/income?month=${month}`) });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const d = q.data;

  return (
    <>
      <PageTitle title="Income" sub="Salary and other money in" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="This month so far" value={d.thisMonth} hint={`${d.count} deposits`} />
        <Stat label="Monthly average" value={d.average} />
        <Stat label="Reliable monthly income" value={d.reliable} hint="Salary-like sources only" tone="good" />
      </div>
      <section className="card mt-4">
        <h2 className="card-title">By month</h2>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.byMonth} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="month" tickFormatter={shortMonth} />
              <YAxis width={56} tickFormatter={v => `${Math.round(v / 1000)}k`} />
              <RTooltip formatter={(v) => money(Number(v))} labelFormatter={m => monthName(m as string)} />
              <Bar isAnimationActive={false} dataKey="total" name="Income" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="card mt-4">
        <h2 className="card-title">Sources</h2>
        <ul className="mt-1 divide-y text-sm">
          {d.sources.map(s => (
            <li key={s.description} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><div className="truncate font-medium">{s.description}</div><div className="text-xs text-fg-subtle">{s.n} deposits · last {day(s.last_seen)}{s.reliable ? ' · regular' : ''}</div></div>
              <div className="text-end"><Money value={s.avg_amt} className="font-semibold" /><div className="text-xs text-fg-subtle">avg</div></div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
