import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, type Simple as SimpleData } from '../api';
import { day, money } from '../format';
import { tr } from '../i18n';
import { ErrorBox, Loading, Progress } from '@/components/ui';

/** One number, for whoever just wants to know if today is fine. */
export default function Simple() {
  const q = useQuery({ queryKey: ['simple'], queryFn: () => api.get<SimpleData>('/simple') });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const s = q.data;
  const ok = s.perDay > 0;
  return (
    <div className="mx-auto max-w-md space-y-4 pt-4 text-center">
      {!s.hasBudget ? <section className="card py-10"><p>{tr('Set a budget first, and this page will tell you how much you can spend each day.')}</p><Link to="/budget" className="btn btn-primary mt-4 inline-flex">{tr('Set a budget')}</Link></section> : (
        <>
          <section className="card py-10">
            <h1 className="text-sm text-fg-muted">{tr('You can spend today, and stay on budget')}</h1>
            <p className={`mt-3 font-bold ${ok ? 'text-6xl text-positive' : 'text-4xl text-negative'}`}>{ok ? money(s.perDay) : tr('Nothing more today')}</p>
            {!ok && <p className="mt-3 px-4 text-sm text-fg-muted">{tr('The month’s budget is used up. Every day without spending helps.')}</p>}
            <div className="mt-6 px-6"><Progress value={s.spent} max={s.limit} status={s.left < 0 ? 'over' : undefined} className="h-2.5" /></div>
            <p className="mt-2 text-sm text-fg-muted">{tr('{a} left until {d}', { a: money(s.left), d: day(s.monthEnd) })}</p>
          </section>
          {s.due.length > 0 && (
            <section className="card text-start"><h2 className="card-title">{tr('Still to be charged')}<b className="num">{money(s.dueTotal)}</b></h2>
              <ul className="mt-1 divide-y text-sm">{s.due.map(d => <li key={d.description} className="flex justify-between gap-3 py-2"><span className="truncate">{d.description} <span className="text-fg-subtle">· {day(d.date)}</span></span><span className="num">{money(d.amount)}</span></li>)}</ul></section>
          )}
        </>
      )}
    </div>
  );
}
