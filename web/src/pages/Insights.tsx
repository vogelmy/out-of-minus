import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Info, OctagonAlert, TriangleAlert, X } from 'lucide-react';
import { api, type Alert, type Plan } from '../api';
import { money } from '../format';
import { ErrorBox, Loading, PageTitle, Stat } from '@/components/ui';

const ICON = { critical: OctagonAlert, warning: TriangleAlert, info: Info };
const TONE = { critical: 'text-negative', warning: 'text-amber-500', info: 'text-primary' };

export function dismissed(): string[] {
  try { return JSON.parse(localStorage.getItem('oom-dismissed') ?? '[]'); } catch { return []; }
}
export function dismiss(id: string) {
  try { localStorage.setItem('oom-dismissed', JSON.stringify([...new Set([...dismissed(), id])].slice(-300))); } catch { /* storage unavailable */ }
}

export default function Insights() {
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: () => api.get<{ alerts: Alert[] }>('/alerts') });
  const plan = useQuery({ queryKey: ['plan'], queryFn: () => api.get<Plan>('/plan') });
  const [gone, setGone] = useState<string[]>(dismissed());
  if (alerts.isLoading) return <Loading />;
  if (alerts.error || !alerts.data) return <ErrorBox error={alerts.error} />;
  const list = alerts.data.alerts.filter(a => !gone.includes(a.id));
  const p = plan.data;
  return (
    <>
      <PageTitle title="Insights & alerts" sub="Things worth knowing, worked out from your own numbers" />
      {p && (
        <section className={`card mb-4 ${p.isTight ? 'border-amber-300 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/20' : ''}`}>
          <h2 className="card-title">{p.isTight ? 'This month looks tight' : 'This month looks fine'}</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Usual monthly income" value={p.income} />
            <Stat label="Projected spending" value={p.projectedSpend} hint={`Fixed ${money(p.fixedExpected)}`} />
            <Stat label={p.gap > 0 ? 'Projected shortfall' : 'Projected surplus'} value={Math.abs(p.gap)} tone={p.gap > 0 ? 'bad' : 'good'} />
          </div>
          {p.isTight && p.cuts.length > 0 && (
            <div className="mt-4">
              <div className="text-sm font-medium">Where to trim, based on what each category usually costs:</div>
              <ul className="mt-1 divide-y text-sm">
                {p.cuts.map(c => <li key={c.category} className="flex justify-between py-2"><span>{c.category}</span><span className="num text-fg-subtle">on pace for {money(c.projected)} · cut about <b className="text-fg">{money(c.suggestedCut)}</b></span></li>)}
              </ul>
            </div>
          )}
        </section>
      )}
      {list.length === 0 ? <div className="card py-10 text-center text-sm text-fg-subtle">Nothing needs your attention.</div> : (
        <ul className="space-y-3">
          {list.map(a => {
            const Icon = ICON[a.severity];
            return (
              <li key={a.id} className="card flex items-start gap-3">
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${TONE[a.severity]}`} />
                <div className="min-w-0 flex-1"><div className="font-semibold">{a.title}</div><p className="text-sm text-fg-muted">{a.message}</p><Link to={a.link} className="mt-1 inline-block text-sm font-medium text-primary hover:underline">Open</Link></div>
                <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label="Dismiss" onClick={() => { dismiss(a.id); setGone(dismissed()); }}><X className="h-4 w-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-fg-subtle">Dismissed alerts are remembered on this device only.</p>
    </>
  );
}
