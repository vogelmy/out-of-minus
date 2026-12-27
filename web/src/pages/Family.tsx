import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Pencil, Trash2 } from 'lucide-react';
import { api, type FamilyData, type PlanSettings } from '../api';
import { app } from '../household';
import { day, money, shortMonth } from '../format';
import { tr } from '../i18n';
import { Empty, ErrorBox, Loading, PageTitle, Progress } from '@/components/ui';
import { Field, SaveError, useSave } from '@/components/forms';
import { LosingMoney } from '@/components/Answers';

function Agreed({ plan }: { plan: FamilyData['plan'] }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(plan);
  const { save, error, pending } = useSave();
  const total = plan.cuts.reduce((s, c) => s + c.save, 0);
  const empty = !plan.goal && !plan.cuts.length && !plan.milestones.length;
  const patch = (p: Partial<PlanSettings>) => setV({ ...v, ...p });
  return (
    <section className="card">
      <div className="flex items-center justify-between"><h2 className="card-title">{tr('What we agreed')}</h2>
        {!app.demo && !edit && <button type="button" className="btn btn-sm" onClick={() => { setV(plan); setEdit(true); }}><Pencil className="h-4 w-4" /> {tr('Edit')}</button>}</div>
      {edit ? (
        <form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (await save('/settings', { plan: v })) setEdit(false); }}>
          <Field label={tr('Our goal')}><textarea className="input min-h-16 w-full py-2" value={v.goal} onChange={e => patch({ goal: e.target.value })} /></Field>
          <div className="space-y-2"><div className="label">{tr('What we’re cutting')}</div>
            {v.cuts.map((c, i) => (
              <div key={i} className="flex items-end gap-2">
                <Field label={tr('What')} className="flex-1"><input className="input w-full" value={c.text} onChange={e => patch({ cuts: v.cuts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} /></Field>
                <Field label={tr('Saves a month (₪)')} className="w-32"><input className="input w-full" type="number" min={0} value={c.save || ''} onChange={e => patch({ cuts: v.cuts.map((x, j) => (j === i ? { ...x, save: Number(e.target.value) } : x)) })} /></Field>
                <button type="button" className="btn-ghost btn-icon" aria-label={tr('Delete')} onClick={() => patch({ cuts: v.cuts.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => patch({ cuts: [...v.cuts, { text: '', save: 0 }] })}>{tr('Add')}</button></div>
          <div className="space-y-2"><div className="label">{tr('Milestones')}</div>
            {v.milestones.map((m, i) => (
              <div key={i} className="flex items-end gap-2">
                <Field label={tr('When')} className="w-32"><input className="input w-full" value={m.when} onChange={e => patch({ milestones: v.milestones.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)) })} /></Field>
                <Field label={tr('What')} className="flex-1"><input className="input w-full" value={m.text} onChange={e => patch({ milestones: v.milestones.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} /></Field>
                <button type="button" className="btn-ghost btn-icon" aria-label={tr('Delete')} onClick={() => patch({ milestones: v.milestones.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => patch({ milestones: [...v.milestones, { when: '', text: '' }] })}>{tr('Add')}</button></div>
          <div className="flex gap-2"><button className="btn btn-primary" disabled={pending}>{tr('Save')}</button><button type="button" className="btn" onClick={() => setEdit(false)}>{tr('Cancel')}</button></div>
          <SaveError error={error} />
        </form>
      ) : empty ? <p className="py-4 text-sm text-fg-subtle">{tr('Nothing written yet. Write what you decide together.')}</p> : (
        <>
          {plan.goal && <p className="mt-1 text-lg font-semibold">{plan.goal}</p>}
          {plan.cuts.length > 0 && <ul className="mt-3 divide-y text-sm">{plan.cuts.map(c => <li key={c.text} className="flex justify-between gap-3 py-2"><span>{c.text}</span>{c.save > 0 && <b className="num text-positive">{money(c.save)}</b>}</li>)}</ul>}
          {total > 0 && <p className="mt-2 text-sm font-semibold">{tr('Together: {x} a month', { x: money(total) })}</p>}
          {plan.milestones.length > 0 && <ol className="mt-4 space-y-2 border-s-2 ps-4 text-sm">{plan.milestones.map(m => <li key={m.when + m.text}><b>{m.when}</b> {m.text}</li>)}</ol>}
        </>
      )}
    </section>
  );
}

export default function Family() {
  const q = useQuery({ queryKey: ['family'], queryFn: () => api.get<FamilyData>('/family') });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const f = q.data;
  const max = f.groups[0]?.monthly ?? 1;
  return (
    <>
      <PageTitle title={app.householdName || tr('Family view')} sub={tr('The page to go through together')} />
      <LosingMoney f={f} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="card-title">{tr('Money in and money out')}</h2>
          <div className="h-60" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={f.months} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="month" tickFormatter={shortMonth} /><YAxis width={48} tickFormatter={v => `${Math.round(v / 1000)}k`} />
                <RTooltip formatter={v => money(Number(v))} labelFormatter={m => shortMonth(String(m))} />
                <Bar isAnimationActive={false} dataKey="in" name={tr('Money in')} fill="var(--positive)" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="out" name={tr('Money out')} fill="var(--negative)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex gap-4 text-xs text-fg-muted">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--positive)]" />{tr('Money in')}</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--negative)]" />{tr('Money out')}</span>
          </div>
        </section>
        <section className="card">
          <h2 className="card-title">{tr('Where the money goes')}</h2>
          {f.groups.length === 0 ? <Empty>{tr('Not enough history yet.')}</Empty> : <>
            <p className="text-xs text-fg-subtle">{tr('Average a month over the last {n} full months', { n: f.monthsUsed })}</p>
            <ul className="mt-2 space-y-2.5 text-sm">
              {f.groups.slice(0, 12).map(g => <li key={g.name}><div className="mb-1 flex justify-between gap-3"><span className="truncate">{tr(g.name)}</span><b className="num">{money(g.monthly)}</b></div><Progress value={g.monthly} max={max} /></li>)}
            </ul></>}
        </section>
        <section className="card">
          <h2 className="card-title">{tr('Day-to-day spending, week by week')}</h2>
          {!f.weekly ? <Empty>{tr('Needs about three months of history.')}</Empty> : <>
            <p className="text-xs text-fg-subtle">{tr('Without fixed costs such as rent, loans and insurance. The last bar is this week so far.')}</p>
            <div className="mt-2 h-52" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={f.weekly.weeks} margin={{ left: 0, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="start" tickFormatter={d => day(d)} minTickGap={24} /><YAxis width={48} tickFormatter={v => `${(v / 1000).toFixed(1)}k`} />
                  <RTooltip formatter={v => money(Number(v))} labelFormatter={d => day(String(d))} />
                  <Bar isAnimationActive={false} dataKey="total" name={tr('Spending')} radius={[4, 4, 0, 0]}>
                    {f.weekly.weeks.map((w, i) => <Cell key={w.start} fill={i >= 11 ? 'var(--chart-1)' : 'var(--chart-5)'} fillOpacity={w.partial ? 0.45 : 1} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <h3 className="mt-4 text-sm font-semibold">{tr('What changed')}</h3>
            <ul className="mt-1 divide-y text-sm">
              {f.weekly.groups.map(g => <li key={g.name} className="flex justify-between py-1.5"><span>{tr(g.name)}</span><span className={`num ${g.saved >= 0 ? 'text-positive' : 'text-negative'}`}>{g.saved >= 0 ? tr('{x} less', { x: money(g.saved) }) : tr('{x} more', { x: money(-g.saved) })}</span></li>)}
            </ul></>}
        </section>
        <Agreed plan={f.plan} />
      </div>
    </>
  );
}
