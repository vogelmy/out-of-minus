import { useQuery } from '@tanstack/react-query';
import { api, type OneThing, type SaveIdeas } from '../api';
import { money } from '../format';
import { useMonth } from '../state';
import { ErrorBox, Loading, Money, PageTitle, Stat } from '@/components/ui';

export default function Save() {
  const { month } = useMonth();
  const save = useQuery({ queryKey: ['save', month], queryFn: () => api.get<SaveIdeas>(`/save?month=${month}`) });
  const one = useQuery({ queryKey: ['one-thing', month], queryFn: () => api.get<OneThing>(`/one-thing?month=${month}`) });
  if (save.isLoading) return <Loading />;
  if (save.error || !save.data) return <ErrorBox error={save.error} />;
  const s = save.data;

  return (
    <>
      <PageTitle title="Ways to save" sub="Where the money quietly leaks" />
      {one.data?.best && (
        <div className="card mb-4 border-primary/25 bg-primary/5">
          <div className="text-xs font-semibold uppercase tracking-wide text-primary">Best move · worth {money(one.data.best.annual)} a year</div>
          <div className="mt-1 text-lg font-bold">{one.data.best.title}</div>
          <p className="mt-0.5 text-sm text-fg-muted">{one.data.best.detail}</p>
          {one.data.alternatives.length > 0 && (
            <ul className="mt-3 space-y-2 border-t pt-3 text-sm">
              {one.data.alternatives.map(a => <li key={a.title}><span className="font-medium">{a.title}</span> <span className="text-fg-subtle">{a.detail}</span></li>)}
            </ul>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Subscriptions & recurring" value={s.subscriptions.monthly} hint={`${s.subscriptions.count} items · ${money(s.subscriptions.annual)}/yr`} />
        <Stat label="Small charges (under ₪60)" value={s.small.total} hint={`${s.small.n} payments in 3 months`} tone="warn" />
        <Stat label="Top habit" value={s.habits[0]?.description ?? '—'} hint={s.habits[0] ? `${s.habits[0].n} visits · ${money(s.habits[0].total)}` : undefined} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="card-title">Repeat habits</h2>
          <ul className="mt-1 divide-y text-sm">
            {s.habits.map(h => (
              <li key={h.description} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0"><div className="truncate font-medium">{h.description}</div><div className="text-xs text-fg-subtle">{h.n} times · avg {money(h.avg_amt)}</div></div>
                <Money value={h.total} />
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2 className="card-title">Largest recurring charges</h2>
          <ul className="mt-1 divide-y text-sm">
            {s.subscriptions.top.map(t => (
              <li key={t.description} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0"><div className="truncate font-medium">{t.description}</div><div className="text-xs text-fg-subtle">{t.months} months in a row</div></div>
                <Money value={t.avg_amt} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
