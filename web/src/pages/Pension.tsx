import { useQuery } from '@tanstack/react-query';
import { Lock, LockOpen } from 'lucide-react';
import { api, type NetWorth as NW } from '../api';
import { money } from '../format';
import { ErrorBox, Loading, Money, PageTitle, Stat } from '@/components/ui';
import { ASSET_TYPES } from './NetWorth';

const LONG_TERM = ['pension', 'keren_hishtalmut', 'kupat_gemel'];

export default function Pension() {
  const q = useQuery({ queryKey: ['networth'], queryFn: () => api.get<NW>('/networth') });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const funds = q.data.assets.filter(a => LONG_TERM.includes(a.type));
  const total = funds.reduce((s, a) => s + a.value, 0);
  const monthly = funds.reduce((s, a) => s + (a.monthly_deposit ?? 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const open = funds.filter(a => a.liquid_date && a.liquid_date <= today).reduce((s, a) => s + a.value, 0);
  return (
    <>
      <PageTitle title="Pension & long-term funds" sub="Add or edit these under Net worth. This page is the retirement view." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat index={0} label="Total saved" value={total} />
        <Stat index={1} label="Deposited each month" value={monthly} />
        <Stat index={2} label="Available today" value={open} hint="Study and provident funds unlock first" />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {funds.map(a => {
          const free = a.liquid_date && a.liquid_date <= today;
          return (
            <section key={a.id} className="card">
              <div className="flex items-start justify-between gap-3">
                <div><div className="font-semibold">{a.name}</div><div className="text-xs text-fg-subtle">{ASSET_TYPES[a.type]}{a.provider ? ` · ${a.provider}` : ''}</div></div>
                <Money value={a.value} className="text-lg font-bold" />
              </div>
              <dl className="mt-3 space-y-1.5 text-sm">
                {a.monthly_deposit != null && <div className="flex justify-between"><dt className="text-fg-subtle">Monthly deposit</dt><dd className="num">{money(a.monthly_deposit)}</dd></div>}
                {a.track && <div className="flex justify-between gap-3"><dt className="text-fg-subtle">Track</dt><dd className="text-end">{a.track}</dd></div>}
                {a.management_fee && <div className="flex justify-between gap-3"><dt className="text-fg-subtle">Fees</dt><dd className="text-end">{a.management_fee}</dd></div>}
                <div className="flex items-center justify-between"><dt className="text-fg-subtle">Access</dt><dd className="flex items-center gap-1.5">{free ? <><LockOpen className="h-3.5 w-3.5 text-positive" />Available now</> : <><Lock className="h-3.5 w-3.5 text-fg-subtle" />{a.liquid_date ? new Date(a.liquid_date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : 'Locked'}</>}</dd></div>
              </dl>
            </section>
          );
        })}
      </div>
    </>
  );
}
