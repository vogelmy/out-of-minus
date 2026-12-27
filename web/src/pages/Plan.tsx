import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Info, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { api, type Debt, type Overview, type Payoff } from '../api';
import { app } from '../household';
import { calendarMonth, money } from '../format';
import { span, tr } from '../i18n';
import { ErrorBox, Loading, PageTitle, Segmented, Stat } from '@/components/ui';
import { Field, SaveError, useSave } from '@/components/forms';

export function warningText(w: Payoff['warnings'][number]): string {
  if (w.code === 'losing') return tr('A usual month loses {x}. Until that stops, this date is a hope and not a plan.', { x: money(w.amount) });
  if (w.code === 'extra_too_big') return tr('A usual month leaves {x}, which is less than the extra in this plan.', { x: money(w.amount) });
  if (w.code === 'no_rate') return tr('No interest rate is set for {n}, so it is counted as 0%.', { n: (w.names ?? []).join(', ') });
  return tr('The overdraft rate is a guess ({x}%). Put yours in Settings.', { x: w.amount ?? '' });
}

const KINDS = ['loan', 'mortgage', 'card', 'family', 'other'];
const blank = { id: '', name: '', lender: '', kind: 'loan', balance: '', monthly_payment: '', rate: '', payments_left: '', account_id: '', note: '' };
type Form = typeof blank;

function DebtForm({ start, onDone }: { start: Form; onDone: () => void }) {
  const [v, setV] = useState(start);
  const { save, error, pending } = useSave();
  const accounts = useQuery({ queryKey: ['overview', 'accounts'], queryFn: () => api.get<Overview>('/overview') });
  const text = (k: keyof Form, label: string, extra: Record<string, unknown> = {}, className = 'w-40') => (
    <Field label={tr(label)} className={className}><input className="input w-full" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} {...extra} /></Field>
  );
  const num = { type: 'number', min: 0, step: 'any' };
  return (
    <form className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border p-3" onSubmit={async e => {
      e.preventDefault();
      const ok = await save('/debt', { ...v, rate: v.rate === '' ? null : Number(v.rate) / 100 });
      if (ok) onDone();
    }}>
      {text('name', 'Name', { required: true, autoFocus: true }, 'w-52')}
      {text('lender', 'Lender')}
      <Field label={tr('Kind')} className="w-40"><select className="input w-full" value={v.kind} onChange={e => setV({ ...v, kind: e.target.value })}>{KINDS.map(k => <option key={k} value={k}>{tr(k)}</option>)}</select></Field>
      {!v.account_id && text('balance', 'Balance (₪)', { ...num, required: true }, 'w-32')}
      {text('monthly_payment', 'Payment a month (₪)', num, 'w-40')}
      {text('rate', 'Interest, % a year', { ...num, max: 100 }, 'w-36')}
      {text('payments_left', 'Payments left', { ...num, step: 1 }, 'w-32')}
      <Field label={tr('Follow a synced account')} className="w-52">
        <select className="input w-full" value={v.account_id} onChange={e => setV({ ...v, account_id: e.target.value })}>
          <option value="">{tr('No, I’ll update it')}</option>
          {accounts.data?.accounts.filter(a => a.has_balance).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      {text('note', 'Note', {}, 'w-52')}
      <button type="submit" className="btn btn-primary" disabled={pending}>{tr('Save')}</button>
      <button type="button" className="btn" onClick={onDone}>{tr('Cancel')}</button>
      <SaveError error={error} />
    </form>
  );
}

export default function Plan() {
  const [extra, setExtra] = useState<number | null>(null);
  const [strategy, setStrategy] = useState<Payoff['strategy'] | null>(null);
  const [asked, setAsked] = useState<number | null>(null);
  const [editing, setEditing] = useState<Form | null>(null);
  const [boost, setBoost] = useState({ month: '', amount: '', label: '' });
  const { save, remove, error, pending } = useSave();
  // wait for the slider to rest before asking for a new plan
  useEffect(() => { const t = setTimeout(() => setAsked(extra), 180); return () => clearTimeout(t); }, [extra]);
  const q = useQuery({
    queryKey: ['payoff', asked, strategy], placeholderData: keepPreviousData,
    queryFn: () => api.get<Payoff>(`/payoff?${new URLSearchParams({ ...(asked !== null ? { extra: String(asked) } : {}), ...(strategy ? { strategy } : {}) })}`),
  });
  const chart = useMemo(() => {
    if (!q.data) return [];
    const a = q.data.plan.timeline, b = q.data.baseline.timeline;
    const n = Math.min(Math.max(a.length, Math.min(b.length, a.length * 2)), 361);
    return Array.from({ length: n }, (_, i) => ({ month: (b[i] ?? a[i]).month, plan: a[i]?.total ?? (q.data!.plan.debtFree ? 0 : undefined), nothing: b[i]?.total ?? (q.data!.baseline.debtFree ? 0 : undefined) }));
  }, [q.data]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const p = q.data;
  const x = extra ?? p.extra;
  const strat = strategy ?? p.strategy;
  const top = Math.max(3000, Math.ceil(((p.usual?.result ?? 0) * 1.5) / 500) * 500, Math.ceil(p.settings.extra / 500) * 500);
  const changed = x !== p.settings.extra || strat !== p.settings.strategy;
  const plan = (patch: object) => save('/settings', { plan: patch });
  const edit = (d: Debt) => setEditing({
    id: d.id, name: d.name, lender: d.lender ?? '', kind: d.kind, balance: String(d.balance), monthly_payment: String(d.monthly_payment || ''),
    rate: d.rate === null ? '' : String(+(d.rate * 100).toFixed(3)), payments_left: String(d.payments_left ?? ''), account_id: d.account_id ?? '', note: d.note ?? '',
  });

  return (
    <>
      <PageTitle title={tr('Debt-free plan')} sub={tr('When you will be out of debt, and what gets you there sooner')} />

      {p.total > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="col-span-2 rounded-2xl p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg, var(--chart-6), var(--chart-1) 60%)' }}>
              <div className="text-sm font-medium opacity-90">{tr('Debt-free in')}</div>
              <div className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl" data-testid="debt-free">{p.plan.debtFree ? calendarMonth(p.plan.debtFree) : tr('Not with these payments')}</div>
              <div className="mt-1 text-sm opacity-90">
                {p.plan.months !== null ? span(p.plan.months) : `${tr('The payments don’t cover the interest yet.')} ${tr('Try an extra amount each month, below.')}`}
              </div>
            </div>
            <Stat index={1} label={tr('Total owed')} value={p.total} hint={p.plan.months !== null ? <>{tr('Interest until then')}: {money(p.plan.totalInterest)}</> : undefined} />
            <Stat index={2} label={tr('Compared with changing nothing')} tone={p.plan.debtFree && (p.monthsSaved || p.baseline.months === null) ? 'good' : undefined}
              value={p.monthsSaved ? tr('{t} sooner', { t: span(p.monthsSaved) }) : p.plan.debtFree ? tr('It has an end') : '—'}
              hint={p.interestSaved !== null ? tr('saves {x} in interest', { x: money(p.interestSaved) }) : p.baseline.months === null && p.plan.debtFree ? tr('Without a plan some debts never clear.') : undefined} />
          </div>

          {p.warnings.map(w => (
            <p key={w.code} className={`mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${w.code === 'losing' || w.code === 'extra_too_big' ? 'bg-amber-500/12 font-medium' : 'bg-muted text-fg-muted'}`}>
              {w.code === 'losing' || w.code === 'extra_too_big' ? <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}{warningText(w)}
            </p>
          ))}

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <section className="card">
              <label className="card-title" htmlFor="extra">{tr('Extra each month')}</label>
              <div className="mt-1 text-2xl font-bold">{money(x)}</div>
              <input id="extra" type="range" className="mt-2 w-full accent-[var(--primary)]" min={0} max={top} step={50} value={Math.min(x, top)} onChange={e => setExtra(Number(e.target.value))} />
              <p className="text-xs text-fg-subtle">{tr('On top of the normal payments. When a debt clears, its payment moves on to the next one.')}</p>
              <div className="mt-4 text-sm font-semibold">{tr('Which debt first?')}</div>
              <div className="mt-2"><Segmented value={strat} onChange={setStrategy} options={[{ value: 'avalanche', label: tr('Highest interest') }, { value: 'snowball', label: tr('Smallest balance') }]} /></div>
              <p className="mt-2 text-xs text-fg-subtle">
                {tr('Highest interest first costs the least. Smallest first gives a quick win.')}{' '}
                {p.otherStrategy.debtFree && tr('The other way: {d}, {x} interest.', { d: calendarMonth(p.otherStrategy.debtFree), x: money(p.otherStrategy.totalInterest) })}
              </p>
              <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={p.settings.includeMortgage} disabled={pending || app.demo} onChange={e => plan({ includeMortgage: e.target.checked })} /> {tr('Include the mortgage')}</label>
              {!app.demo && <button type="button" className="btn btn-primary mt-3" disabled={!changed || pending} onClick={() => plan({ extra: x, strategy: strat })}>{tr('Save this plan')}</button>}
              <SaveError error={error} />
            </section>

            <section className="card lg:col-span-2">
              <h2 className="card-title">{tr('What you owe, month by month')}</h2>
              <div className="h-64" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart} margin={{ left: 0, right: 12, top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="month" minTickGap={24} ticks={chart.map(c => c.month).filter(m => m.endsWith('-01'))} tickFormatter={m => String(m).slice(0, 4)} />
                    <YAxis width={52} domain={[0, 'auto']} tickFormatter={v => `${Math.round(v / 1000)}k`} />
                    <RTooltip formatter={v => money(Number(v))} labelFormatter={m => calendarMonth(String(m))} />
                    <Line type="monotone" isAnimationActive={false} dot={false} dataKey="nothing" name={tr('Changing nothing')} stroke="var(--fg-subtle, #98a2b3)" strokeWidth={2} strokeDasharray="5 5" />
                    <Line type="monotone" isAnimationActive={false} dot={false} dataKey="plan" name={tr('With the plan')} stroke="var(--chart-1)" strokeWidth={3} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-fg-muted">
                <span className="flex items-center gap-1.5"><span className="h-1 w-5 rounded-full bg-[var(--chart-1)]" />{tr('With the plan')}</span>
                <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-fg-subtle" />{tr('Changing nothing')}</span>
              </div>
            </section>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <section className="card">
              <h2 className="card-title">{tr('The order they clear')}</h2>
              <ol className="mt-1 divide-y text-sm">
                {p.plan.order.map((o, i) => <li key={o.id} className="flex items-center gap-3 py-2"><span className="icon-tile h-6 w-6 text-xs font-bold">{i + 1}</span><span className="min-w-0 flex-1 truncate font-medium">{o.name}</span><span className="text-fg-muted">{calendarMonth(o.month)}</span></li>)}
                {p.plan.stuck.map(n => <li key={n} className="flex justify-between py-2"><span>{n}</span><span className="text-negative">{tr('No date yet')}</span></li>)}
              </ol>
            </section>
            <section className="card">
              <h2 className="card-title">{tr('One-off money')}</h2>
              <p className="text-sm text-fg-muted">{tr('A bonus, a tax refund, a gift: which month, and how much goes to debt.')}</p>
              <ul className="mt-1 divide-y text-sm">
                {p.settings.boosts.map((b, i) => (
                  <li key={i} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1">{calendarMonth(b.month)}{b.label ? ` · ${b.label}` : ''}</span><b className="num">{money(b.amount)}</b>
                    {!app.demo && <button type="button" className="btn-ghost btn-icon" aria-label={tr('Delete')} onClick={() => plan({ boosts: p.settings.boosts.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>}</li>
                ))}
              </ul>
              {!app.demo && (
                <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={async e => { e.preventDefault(); if (await plan({ boosts: [...p.settings.boosts, { ...boost, amount: Number(boost.amount) }] })) setBoost({ month: '', amount: '', label: '' }); }}>
                  <Field label={tr('Month')} className="w-40"><input className="input w-full" type="month" pattern="\d{4}-\d{2}" placeholder="2027-04" required value={boost.month} onChange={e => setBoost({ ...boost, month: e.target.value })} /></Field>
                  <Field label={tr('Amount')} className="w-28"><input className="input w-full" type="number" min={1} step="any" required value={boost.amount} onChange={e => setBoost({ ...boost, amount: e.target.value })} /></Field>
                  <Field label={tr('What for (optional)')} className="w-40"><input className="input w-full" value={boost.label} onChange={e => setBoost({ ...boost, label: e.target.value })} /></Field>
                  <button className="btn" disabled={pending}>{tr('Add')}</button>
                </form>
              )}
            </section>
          </div>
        </>
      )}

      <section className="card mt-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="card-title">{tr('Your debts')}</h2>
          {!app.demo && !editing && <button type="button" className="btn btn-sm" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> {tr('Add a debt')}</button>}
        </div>
        {editing && <DebtForm key={editing.id || 'new'} start={editing} onDone={() => setEditing(null)} />}
        {p.debts.length === 0 && !editing && <p className="py-6 text-center text-sm text-fg-subtle">{tr('No debts here yet. Add a loan, and an overdraft shows up by itself.')}</p>}
        <ul className="mt-1 divide-y">
          {p.debts.map(d => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{d.name} <span className="chip ms-1">{tr(d.kind)}</span></div>
                <div className="text-xs text-fg-subtle">
                  {[d.lender, d.rate === null ? tr('no rate set') : tr('{x}% a year', { x: +(d.rate * 100).toFixed(2) }), d.monthly_payment > 0 && tr('{x} a month', { x: money(d.monthly_payment) }),
                    d.payments_left && tr('{n} payments left', { n: d.payments_left }), d.live && tr('read from your bank balance'), d.note].filter(Boolean).join(' · ')}
                </div>
              </div>
              <b className="num text-base">{money(d.balance)}</b>
              {!d.live && !app.demo && (
                <span className="flex">
                  <button type="button" className="btn-ghost btn-icon" aria-label={`${tr('Edit')}: ${d.name}`} onClick={() => edit(d)}><Pencil className="h-4 w-4" /></button>
                  <button type="button" className="btn-ghost btn-icon" aria-label={`${tr('Delete')}: ${d.name}`} onClick={() => { if (confirm(tr('Delete "{n}"?', { n: d.name }))) remove(`/debt?id=${encodeURIComponent(d.id)}`); }}><Trash2 className="h-4 w-4" /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-4 text-xs text-fg-subtle">{tr('This is arithmetic, not financial advice.')}</p>
    </>
  );
}
