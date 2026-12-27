import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2, X } from 'lucide-react';
import { api, type EventTag } from '../api';
import { day, money } from '../format';
import { ErrorBox, Loading, Money, PageTitle, Progress } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

interface Detail { events: EventTag[]; transactions?: { id: string; date: string; description: string; amount: number; category: string | null }[] }

export default function Events() {
  const [open, setOpen] = useState<number | null>(null);
  const q = useQuery({ queryKey: ['events', open], queryFn: () => api.get<Detail>(`/events${open ? `?id=${open}` : ''}`) });
  const { save, remove, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  return (
    <>
      <PageTitle title="Events & tags" sub="Group spending that belongs together, like a holiday or a renovation, and give it its own budget" />
      <div className="grid gap-4 md:grid-cols-2">
        {q.data.events.map(e => (
          <section key={e.id} className={`card ${open === e.id ? 'ring-2 ring-primary/40' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <button type="button" className="min-w-0 text-start" onClick={() => setOpen(open === e.id ? null : e.id)}>
                <div className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: e.color ?? 'var(--chart-1)' }} />{e.name}</div>
                <div className="text-xs text-fg-subtle">{e.start_date ? `${day(e.start_date)} – ${day(e.end_date)}` : 'No dates'} · {e.n} transactions</div>
              </button>
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Delete ${e.name}`} onClick={() => { if (confirm(`Delete ${e.name}? The transactions stay.`)) remove(`/crud/tags?id=${e.id}`); }}><Trash2 className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 flex items-baseline justify-between"><Money value={e.spent} className="text-xl font-bold" />{e.budget ? <span className="num text-xs text-fg-subtle">of {money(e.budget)}</span> : null}</div>
            {e.budget ? <Progress value={e.spent} max={e.budget} status={e.spent > e.budget ? 'over' : undefined} className="mt-2" /> : null}
            {e.start_date && e.end_date && <button type="button" className="btn btn-sm mt-3" onClick={() => save('/events/attach', { tag_id: e.id })}>Add everything spent in these dates</button>}
            {open === e.id && q.data.transactions && (
              <ul className="mt-3 divide-y border-t text-sm">
                {q.data.transactions.length === 0 && <li className="py-3 text-fg-subtle">Nothing tagged yet.</li>}
                {q.data.transactions.map(t => (
                  <li key={t.id} className="flex items-center gap-2 py-2"><span className="min-w-0 flex-1 truncate">{t.description} <span className="text-xs text-fg-subtle">{day(t.date)}</span></span><Money value={t.amount} />
                    <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label="Remove from event" onClick={() => save('/events/attach', { tag_id: e.id, txn_id: t.id, detach: true })}><X className="h-3.5 w-3.5" /></button></li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      <section className="card mt-4">
        <h2 className="card-title">New event</h2>
        <QuickForm pending={pending} fields={[
          { name: 'name', label: 'Name', required: true, width: 'w-48' },
          { name: 'start_date', label: 'From', type: 'date', width: 'w-40' },
          { name: 'end_date', label: 'To', type: 'date', width: 'w-40' },
          { name: 'budget', label: 'Budget (₪)', type: 'number', width: 'w-32' },
        ]} onSubmit={v => save('/crud/tags', { ...v, budget: v.budget ? Number(v.budget) : undefined, color: '#6366f1' })} />
        <SaveError error={error} />
        <p className="mt-3 text-xs text-fg-subtle">Tag individual transactions from the Spending page, or add a whole date range here.</p>
      </section>
    </>
  );
}
