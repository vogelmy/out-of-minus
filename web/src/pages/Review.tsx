import { useQuery } from '@tanstack/react-query';
import { api, type Categories, type ReviewQ } from '../api';
import { app } from '../household';
import { day, money } from '../format';
import { tr } from '../i18n';
import { Empty, ErrorBox, Loading, PageTitle } from '@/components/ui';
import { SaveError, useSave } from '@/components/forms';

const COMMON = ['Groceries', 'Restaurants', 'Transport', 'Health', 'Kids', 'Education', 'Clothing', 'Home & Furniture', 'Leisure', 'Rent & Housing', 'Loan & Mortgage', 'Insurance', 'Charity'];

export default function Review() {
  const q = useQuery({ queryKey: ['review'], queryFn: () => api.get<{ questions: ReviewQ[]; remaining: number }>('/review') });
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Categories>('/categories') });
  const { save, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const options = [...new Set([...COMMON, ...(cats.data?.categories.map(c => c.category) ?? [])])].filter(c => c && c !== 'Uncategorized').sort((a, b) => tr(a).localeCompare(tr(b)));
  const answer = (key: string, action: string, value?: string) => save('/review', { key, action, value });
  const off = pending || app.demo;

  return (
    <>
      <PageTitle title={tr('Review')} sub={tr('Quick questions that make every number more accurate')} />
      <SaveError error={error} />
      {q.data.questions.length === 0 ? <Empty>{tr('All caught up. Nothing needs your attention.')}</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data.questions.map(r => (
            <section key={r.key} className="card">
              <div className="font-semibold"><bdi>{r.key}</bdi></div>
              <p className="mt-0.5 text-sm text-fg-subtle">{tr('{n} times · average {a} · total {b} · last {d}', { n: r.n, a: money(r.avg), b: money(r.total), d: day(r.last_seen) })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <select className="input h-9 w-auto" aria-label={tr('Which category is this?')} value="" disabled={off} onChange={e => answer(r.key, 'category', e.target.value)}>
                  <option value="">{tr('Which category is this?')}</option>{options.map(c => <option key={c} value={c}>{tr(c)}</option>)}
                </select>
                <button type="button" className="btn btn-sm" disabled={off} onClick={() => answer(r.key, 'exclude', 'transfer')}>{tr('Not spending: our own transfer')}</button>
                <button type="button" className="btn btn-sm" disabled={off} onClick={() => answer(r.key, 'exclude', 'lending')}>{tr('Not spending: a loan to someone')}</button>
                <button type="button" className="btn btn-sm" disabled={off} onClick={() => answer(r.key, 'skip')}>{tr('Skip')}</button>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
