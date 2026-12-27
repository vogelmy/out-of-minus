import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Clock, TriangleAlert } from 'lucide-react';
import { api, type Fixed as FixedData, type FixedItem } from '../api';
import { day, money } from '../format';
import { useMonth } from '../state';
import { ErrorBox, Loading, Money, PageTitle, Progress, Stat } from '@/components/ui';

function Row({ i }: { i: FixedItem }) {
  const Icon = i.paid ? CircleCheck : i.overdue ? TriangleAlert : Clock;
  const tone = i.paid ? 'text-positive' : i.overdue ? 'text-amber-500' : 'text-fg-subtle';
  return (
    <li className="flex items-center gap-3 py-2.5 text-sm">
      <Icon className={`h-4 w-4 shrink-0 ${tone}`} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{i.description}</div>
        <div className="text-xs text-fg-subtle">{i.paid ? `Paid ${day(i.paidDate)}` : i.overdue ? `Expected around the ${i.day}th, not seen yet` : `Due around ${day(i.dueDate)}`} · {i.account}</div>
      </div>
      <Money value={i.paid ? i.paidAmount : i.expected} />
    </li>
  );
}

export default function Fixed() {
  const { month } = useMonth();
  const q = useQuery({ queryKey: ['fixed', month], queryFn: () => api.get<FixedData>(`/fixed?month=${month}`) });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const t = d.totals;
  return (
    <>
      <PageTitle title="Fixed this month" sub="Payments that repeat every month, found automatically from your history" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat index={0} label="Fixed costs expected" value={t.expected} />
        <Stat index={1} label="Already paid" value={t.paid} tone="good" />
        <Stat index={2} label="Still to come" value={t.remaining} tone={t.remaining > 0 ? 'warn' : 'good'} />
        <Stat index={3} label="Regular income" value={t.incomeReceived} hint={`of ${money(t.incomeExpected)} expected`} />
      </div>
      <div className="card mt-4"><Progress value={t.paid} max={t.expected} /><p className="mt-2 text-xs text-fg-subtle">{money(t.paid)} of {money(t.expected)} paid so far</p></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card"><h2 className="card-title">Payments</h2><ul className="divide-y">{d.items.map(i => <Row key={i.description} i={i} />)}</ul></section>
        <section className="card"><h2 className="card-title">Income</h2><ul className="divide-y">{d.income.map(i => <Row key={i.description} i={i} />)}</ul></section>
      </div>
    </>
  );
}
