import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Trash2 } from 'lucide-react';
import { api, type NetWorth as NW } from '../api';
import { day, money } from '../format';
import { ErrorBox, Loading, Money, PageTitle, Progress, Stat } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

export const ASSET_TYPES: Record<string, string> = {
  bank_savings: 'Bank savings', deposit: 'Deposit', pension: 'Pension', keren_hishtalmut: 'Study fund', kupat_gemel: 'Provident fund',
  brokerage: 'Investments', real_estate: 'Property', other: 'Other', Bank: 'Bank accounts', Brokerage: 'Stock holdings',
};

export default function NetWorth() {
  const q = useQuery({ queryKey: ['networth'], queryFn: () => api.get<NW>('/networth') });
  const { save, remove, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  const types = Object.entries(d.byType).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const maxType = types[0]?.[1] ?? 1;
  return (
    <>
      <PageTitle title="Net worth" sub="Everything you own minus everything you owe" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat index={0} label="Net worth" value={d.totals.netWorth} tone={d.totals.netWorth < 0 ? 'bad' : 'good'} />
        <Stat index={1} label="Assets" value={d.totals.assets} />
        <Stat index={2} label="Debts" value={d.totals.liabilities} tone="bad" />
        <Stat index={3} label="Available now" value={d.totals.liquid} hint="Not locked in a pension or deposit" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="card-title">Over time</h2>
          <p className="-mt-1 mb-2 text-xs text-fg-subtle">Bank and debt history are real; savings and investments are held at today's value.</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.history} margin={{ left: 0, right: 8, top: 8 }}>
                <defs><linearGradient id="nw" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={day} minTickGap={48} />
                <YAxis width={64} domain={['auto', 'auto']} tickFormatter={v => `${(v / 1e6).toFixed(2)}M`} />
                <RTooltip formatter={(v) => money(Number(v))} labelFormatter={l => day(l as string)} />
                <Area type="monotone" isAnimationActive={false} dataKey="netWorth" name="Net worth" stroke="var(--chart-2)" strokeWidth={2.5} fill="url(#nw)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card">
          <h2 className="card-title">Where it is</h2>
          <ul className="mt-2 space-y-2.5">
            {types.map(([t, v]) => <li key={t}><div className="mb-1 flex justify-between text-sm"><span>{ASSET_TYPES[t] ?? t}</span><Money value={v} /></div><Progress value={v} max={maxType} /></li>)}
          </ul>
        </section>
      </div>
      <section className="card mt-4">
        <h2 className="card-title">Savings & assets</h2>
        <ul className="divide-y text-sm">
          {d.assets.map(a => (
            <li key={a.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{a.name}</div><div className="text-xs text-fg-subtle">{ASSET_TYPES[a.type] ?? a.type}{a.provider ? ` · ${a.provider}` : ''}{a.liquid_date ? ` · available ${day(a.liquid_date)}` : ''}</div></div>
              <input className="input h-8 w-32 text-end" defaultValue={a.value} key={a.value} inputMode="decimal" aria-label={`${a.name} value`}
                onBlur={e => { const v = Number(e.target.value); if (v !== a.value && Number.isFinite(v)) save('/crud/assets', { id: a.id, value: v }); }} />
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Delete ${a.name}`} onClick={() => { if (confirm(`Delete ${a.name}?`)) remove(`/crud/assets?id=${a.id}`); }}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t pt-4">
          <QuickForm pending={pending} fields={[
            { name: 'name', label: 'Name', required: true, width: 'w-48' },
            { name: 'type', label: 'Type', options: ['bank_savings', 'deposit', 'pension', 'keren_hishtalmut', 'kupat_gemel', 'real_estate', 'other'], required: true },
            { name: 'value', label: 'Value (₪)', type: 'number', required: true, width: 'w-32' },
            { name: 'liquid_date', label: 'Available from', type: 'date', width: 'w-40' },
          ]} onSubmit={v => save('/crud/assets', { ...v, value: Number(v.value), currency: 'ILS' })} />
          <SaveError error={error} />
        </div>
      </section>
    </>
  );
}
