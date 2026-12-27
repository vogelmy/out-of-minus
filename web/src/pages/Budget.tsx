import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Afford, type Overview } from '../api';
import { money } from '../format';
import { tr } from '../i18n';
import { useMonth } from '../state';
import { ErrorBox, Loading, PageTitle, Progress, Segmented } from '@/components/ui';
import { Field, SaveError, useSave } from '@/components/forms';
import { categoryIcon } from '@/lib/visuals';

function AffordCheck() {
  const [amount, setAmount] = useState('');
  const n = Number(amount);
  const q = useQuery({ queryKey: ['afford', n], enabled: n > 0, queryFn: () => api.get<Afford>(`/can-i-afford?amount=${n}`) });
  const colour = q.data?.verdict === 'yes' ? 'text-positive' : q.data?.verdict === 'no' ? 'text-negative' : 'text-amber-600 dark:text-amber-400';
  return (
    <section className="card">
      <h2 className="card-title">{tr('Can I afford it?')}</h2>
      <div className="mt-2 flex gap-2">
        <input className="input max-w-40" inputMode="decimal" placeholder={tr('Amount in ₪')} aria-label={tr('Amount in ₪')} value={amount} onChange={e => setAmount(e.target.value)} />
      </div>
      {q.data && (
        <div className="mt-3 text-sm">
          <div className={`text-lg font-bold uppercase ${colour}`}>{tr(q.data.verdict)}</div>
          <p className="mt-1 text-fg-muted">{q.data.reason}</p>
        </div>
      )}
    </section>
  );
}

function AddBudget({ suggestions, onSave, pending }: { suggestions: { category: string; spent: number }[]; onSave: (category: string, limit: number) => Promise<unknown>; pending: boolean }) {
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState('');
  return (
    <section className="card">
      <h2 className="card-title">{tr('Add a budget')}</h2>
      <form className="mt-1 flex flex-wrap items-end gap-2" onSubmit={async e => { e.preventDefault(); if (await onSave(category, Number(limit))) { setCategory(''); setLimit(''); } }}>
        <Field label={tr('Category')} className="min-w-36 flex-1"><input className="input w-full" list="spent-in" required value={category} onChange={e => setCategory(e.target.value)} /></Field>
        <datalist id="spent-in">{suggestions.map(s => <option key={s.category} value={s.category}>{tr(s.category)}</option>)}</datalist>
        <Field label={tr('Limit a month (₪)')} className="w-32"><input className="input w-full" type="number" min={1} step="any" required value={limit} onChange={e => setLimit(e.target.value)} /></Field>
        <button className="btn btn-primary" disabled={pending}>{tr('Add')}</button>
      </form>
    </section>
  );
}

export default function Budget() {
  const { month } = useMonth();
  const { save, remove, error, pending } = useSave();
  const ov = useQuery({ queryKey: ['overview', month], queryFn: () => api.get<Overview>(`/overview?month=${month}`) });
  const [sort, setSort] = useState<'pct' | 'name'>('pct');
  if (ov.isLoading) return <Loading />;
  if (ov.error || !ov.data) return <ErrorBox error={ov.error} />;
  const o = ov.data;
  const rows = [...o.budgets].sort((a, b) => (sort === 'pct' ? b.pct - a.pct : a.category.localeCompare(b.category)));

  return (
    <>
      <PageTitle title={tr('Budget')} sub={tr('{a} of {b} · {p}% of the month gone', { a: money(o.totals.budgetSpent), b: money(o.totals.budgetTotal), p: Math.round(o.pace.fraction * 100) })}
        actions={<Segmented value={sort} onChange={setSort} options={[{ value: 'pct', label: tr('Most used') }, { value: 'name', label: tr('A–Z') }]} />} />
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <SaveError error={error} />
          {rows.length === 0 && <p className="py-8 text-center text-sm text-fg-subtle">{tr('No budgets yet. Add one, or start from what you usually spend.')}</p>}
          <ul className="divide-y">
            {rows.map(b => {
              const Icon = categoryIcon(b.category);
              return (
                <li key={b.category} className="py-3">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-medium"><Icon className="h-4 w-4 shrink-0 text-fg-subtle" /><span className="truncate">{tr(b.category)}</span></span>
                    <span className="flex shrink-0 items-center gap-2 max-sm:ms-6">
                      <span className="num text-xs text-fg-subtle">{tr('{x} of', { x: money(b.spent) })}</span>
                      <input key={b.limit} className="input h-8 w-20 text-end sm:w-24" inputMode="decimal" defaultValue={b.limit}
                        aria-label={`${b.category} monthly limit`}
                        onBlur={e => { const v = Number(e.target.value); if (v > 0 && v !== b.limit) save('/budget', { category: b.category, monthly_limit: v }); }} />
                      <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Remove ${b.category} budget`}
                        onClick={() => { if (confirm(tr('Remove the {c} budget?', { c: tr(b.category) }))) remove(`/budget?category=${encodeURIComponent(b.category)}`); }}><Trash2 className="h-4 w-4" /></button>
                    </span>
                  </div>
                  <Progress value={b.spent} max={b.limit} status={b.pct > 100 ? 'over' : b.pct > 85 ? 'warning' : undefined} />
                </li>
              );
            })}
          </ul>
        </section>
        <div className="space-y-4">
          <AffordCheck />
          <AddBudget suggestions={o.unbudgeted} pending={pending} onSave={(category, monthly_limit) => save('/budget', { category, monthly_limit })} />
          {o.unbudgeted.length > 0 && (
            <section className="card">
              <h2 className="card-title">{tr('Spent with no budget')}</h2>
              <ul className="mt-1 divide-y text-sm">
                {o.unbudgeted.map(u => <li key={u.category} className="flex justify-between py-2"><span>{tr(u.category)}</span><span className="num">{money(u.spent)}</span></li>)}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
