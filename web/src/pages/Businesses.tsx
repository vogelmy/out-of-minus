import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Business } from '../api';
import { day } from '../format';
import { ErrorBox, Loading, Money, PageTitle, Stat } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

interface Data { businesses: Business[]; recent: { id: string; date: string; description: string; amount: number; business_id: number }[] }

export default function Businesses() {
  const q = useQuery({ queryKey: ['businesses'], queryFn: () => api.get<Data>('/businesses') });
  const { save, remove, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const { businesses, recent } = q.data;
  const net = businesses.reduce((s, b) => s + b.net, 0);
  return (
    <>
      <PageTitle title="Businesses" sub="Money that belongs to a business stays out of household income and spending" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat index={0} label="Income" value={businesses.reduce((s, b) => s + b.income, 0)} tone="good" />
        <Stat index={1} label="Expenses" value={businesses.reduce((s, b) => s + b.expenses, 0)} />
        <Stat index={2} label="Net" value={net} tone={net < 0 ? 'bad' : 'good'} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {businesses.map(b => (
          <section key={b.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color ?? 'var(--chart-3)' }} />{b.name}</div>
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Delete ${b.name}`} onClick={() => { if (confirm(`Delete ${b.name}? Its transactions return to household totals.`)) remove(`/crud/businesses?id=${b.id}`); }}><Trash2 className="h-4 w-4" /></button>
            </div>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-fg-subtle">Income</dt><dd><Money value={b.income} /></dd></div>
              <div className="flex justify-between"><dt className="text-fg-subtle">Expenses</dt><dd><Money value={b.expenses} /></dd></div>
              <div className="flex justify-between border-t pt-1.5 font-semibold"><dt>Net</dt><dd><Money value={b.net} colored /></dd></div>
            </dl>
            <div className="mt-1 text-xs text-fg-subtle">{b.n} transactions</div>
          </section>
        ))}
      </div>
      <section className="card mt-4">
        <h2 className="card-title">Recent business transactions</h2>
        <ul className="divide-y text-sm">
          {recent.map(r => <li key={r.id} className="flex items-center justify-between py-2"><span>{r.description} <span className="text-xs text-fg-subtle">{day(r.date)}</span></span><Money value={r.amount} colored /></li>)}
          {recent.length === 0 && <li className="py-3 text-fg-subtle">None yet. Mark a transaction as business from the Spending page.</li>}
        </ul>
      </section>
      <section className="card mt-4">
        <h2 className="card-title">New business</h2>
        <QuickForm pending={pending} fields={[{ name: 'name', label: 'Name', required: true, width: 'w-56' }]} onSubmit={v => save('/crud/businesses', { ...v, color: '#f59e0b' })} />
        <SaveError error={error} />
      </section>
    </>
  );
}
