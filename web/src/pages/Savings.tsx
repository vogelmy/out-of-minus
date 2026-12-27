import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Savings as SavingsData } from '../api';
import { day, money } from '../format';
import { ErrorBox, Loading, Money, PageTitle, Progress, Stat } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

export default function Savings() {
  const q = useQuery({ queryKey: ['savings'], queryFn: () => api.get<SavingsData>('/savings') });
  const { save, remove, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const { funds, capacity: c } = q.data;
  return (
    <>
      <PageTitle title="Savings goals" sub="What you can set aside each month, and where it is headed" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat index={0} label="Typical monthly income" value={c.income} hint={`Average of ${c.months} months`} />
        <Stat index={1} label="Typical monthly spending" value={c.spent} />
        <Stat index={2} label="Can save per month" value={c.monthly} tone={c.monthly < 0 ? 'bad' : 'good'} />
        <Stat index={3} label="Left to allocate" value={c.unallocated} hint={`${money(c.targets)} already targeted`} tone={c.unallocated < 0 ? 'bad' : undefined} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {funds.map(f => (
          <section key={f.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <div><div className="font-semibold">{f.name}</div><div className="text-xs text-fg-subtle">{money(f.monthly_target)} a month{f.goal_date ? ` · goal by ${day(f.goal_date)}` : ''}</div></div>
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Delete ${f.name}`} onClick={() => { if (confirm(`Delete ${f.name}?`)) remove(`/crud/funds?id=${f.id}`); }}><Trash2 className="h-4 w-4" /></button>
            </div>
            {f.goal_amount ? (
              <>
                <div className="mt-3 flex items-baseline justify-between"><Money value={f.balance} className="text-xl font-bold" /><span className="num text-xs text-fg-subtle">of {money(f.goal_amount)}</span></div>
                <Progress value={f.balance} max={f.goal_amount} className="mt-2" />
                <p className="mt-2 text-xs text-fg-subtle">
                  {f.monthsToGoal != null ? `${f.monthsToGoal} months at this pace` : 'Set a monthly target to see the pace'}
                  {f.onTrack === true && <span className="ms-1 font-semibold text-positive">· on track</span>}
                  {f.onTrack === false && <span className="ms-1 font-semibold text-negative">· behind the goal date</span>}
                </p>
              </>
            ) : <div className="mt-3"><Money value={f.balance} className="text-xl font-bold" /></div>}
            <div className="mt-3 flex items-center gap-2 text-xs text-fg-subtle">
              Balance <input className="input h-8 w-28 text-end" key={f.balance} defaultValue={f.balance} inputMode="decimal" aria-label={`${f.name} balance`}
                onBlur={e => { const v = Number(e.target.value); if (v !== f.balance && Number.isFinite(v)) save('/crud/funds', { id: f.id, balance: v }); }} />
            </div>
          </section>
        ))}
      </div>
      <section className="card mt-4">
        <h2 className="card-title">New goal</h2>
        <QuickForm pending={pending} fields={[
          { name: 'name', label: 'Name', required: true, width: 'w-48' },
          { name: 'balance', label: 'Saved so far (₪)', type: 'number', width: 'w-36' },
          { name: 'monthly_target', label: 'Per month (₪)', type: 'number', width: 'w-32' },
          { name: 'goal_amount', label: 'Goal (₪)', type: 'number', width: 'w-32' },
          { name: 'goal_date', label: 'By', type: 'date', width: 'w-40' },
        ]} onSubmit={v => save('/crud/funds', { ...v, balance: Number(v.balance || 0), monthly_target: Number(v.monthly_target || 0), goal_amount: v.goal_amount ? Number(v.goal_amount) : undefined })} />
        <SaveError error={error} />
      </section>
    </>
  );
}
