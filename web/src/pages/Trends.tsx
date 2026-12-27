import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { api, type Trends as TrendsData } from '../api';
import { money, monthName, shortMonth } from '../format';
import { useMonth } from '../state';
import { ErrorBox, Loading, Money, PageTitle } from '@/components/ui';

export default function Trends() {
  const { month } = useMonth();
  const q = useQuery({ queryKey: ['trends', month], queryFn: () => api.get<TrendsData>(`/trends?month=${month}`) });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const movers = [...d.compare].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 10);

  return (
    <>
      <PageTitle title="Trends" sub="Spending and income over the last 12 months" />
      <section className="card">
        <h2 className="card-title">Income vs spending</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.months} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="month" tickFormatter={shortMonth} />
              <YAxis width={56} tickFormatter={v => `${Math.round(v / 1000)}k`} />
              <RTooltip formatter={(v) => money(Number(v))} labelFormatter={m => monthName(m as string)} />
              <Legend />
              <Bar isAnimationActive={false} dataKey="income" name="Income" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
              <Bar isAnimationActive={false} dataKey="spent" name="Spent" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="card mt-4">
        <h2 className="card-title">Biggest changes: {monthName(d.month)} vs {monthName(d.prevMonth)}</h2>
        <table className="table mt-2">
          <thead><tr><th>Category</th><th className="text-end">This month</th><th className="text-end">Last month</th><th className="text-end">Change</th></tr></thead>
          <tbody>
            {movers.map(m => (
              <tr key={m.category}>
                <td>{m.category}</td>
                <td className="text-end"><Money value={m.now} /></td>
                <td className="text-end"><Money value={m.prev} /></td>
                <td className="text-end"><Money value={-m.diff} colored /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
