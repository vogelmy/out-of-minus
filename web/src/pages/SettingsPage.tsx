import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Settings, type SpendGroup } from '../api';
import { app } from '../household';
import { tr } from '../i18n';
import { ErrorBox, Loading, PageTitle } from '@/components/ui';
import { Field, SaveError, useSave } from '@/components/forms';

const words = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);

function Groups({ start }: { start: SpendGroup[] }) {
  const [rows, setRows] = useState(start.map(g => ({ name: g.name, words: g.words.join(', '), categories: g.categories.join(', '), fixed: g.fixed })));
  const [done, setDone] = useState(false);
  const { save, error, pending } = useSave();
  const set = (i: number, p: Partial<(typeof rows)[number]>) => { setDone(false); setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r))); };
  return (
    <section className="card mt-4">
      <h2 className="card-title">{tr('Spending groups')}</h2>
      <p className="text-sm text-fg-muted">{tr('Used on the Family page. A transaction joins the first group whose word is in its description, then the first group with its category.')} {tr('Separate with commas')}.</p>
      <ul className="mt-3 space-y-3">
        {rows.map((r, i) => (
          <li key={i} className="flex flex-wrap items-end gap-2">
            <Field label={tr('Name')} className="w-52"><input className="input w-full" value={r.name} onChange={e => set(i, { name: e.target.value })} /></Field>
            <Field label={tr('Words in the description')} className="min-w-52 flex-1"><input className="input w-full" value={r.words} onChange={e => set(i, { words: e.target.value })} /></Field>
            <Field label={tr('Categories')} className="min-w-52 flex-1"><input className="input w-full" value={r.categories} onChange={e => set(i, { categories: e.target.value })} /></Field>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={r.fixed} onChange={e => set(i, { fixed: e.target.checked })} />{tr('Fixed cost')}</label>
            <button type="button" className="btn-ghost btn-icon" aria-label={`${tr('Delete')}: ${r.name}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn" onClick={() => setRows([...rows, { name: '', words: '', categories: '', fixed: false }])}>{tr('Add a group')}</button>
        <button type="button" className="btn btn-primary" disabled={pending || app.demo} onClick={async () => setDone(!!(await save('/settings', { groups: rows.map(r => ({ ...r, words: words(r.words), categories: words(r.categories) })) })))}>{tr('Save groups')}</button>
        {done && <span className="text-sm text-positive">{tr('Saved')}</span>}
      </div>
      <SaveError error={error} />
    </section>
  );
}

function Rules() {
  const q = useQuery({ queryKey: ['exclusions'], queryFn: () => api.get<{ rules: { id: number; pattern: string; reason: string }[] }>('/exclusions') });
  const { remove, error } = useSave();
  const [note, setNote] = useState('');
  if (!q.data) return null;
  return (
    <section className="card mt-4">
      <h2 className="card-title">{tr('Not counted as spending')}</h2>
      <p className="text-sm text-fg-muted">{tr('Bank rows with these words are money moving, not spending. Delete one and its rows count again.')}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {q.data.rules.map(r => (
          <li key={r.id} className="chip gap-2"><bdi>{r.pattern}</bdi><span className="text-fg-subtle">{tr(r.reason.replace('_', ' '))}</span>
            {!app.demo && <button type="button" aria-label={`${tr('Delete')}: ${r.pattern}`} onClick={async () => { const x = (await remove(`/exclusions?id=${r.id}`)) as { restored: number } | undefined; if (x) setNote(tr('{n} rows count again', { n: x.restored })); }}><Trash2 className="h-3.5 w-3.5" /></button>}</li>
        ))}
      </ul>
      {note && <p className="mt-2 text-sm text-positive">{note}</p>}
      <SaveError error={error} />
    </section>
  );
}

export default function SettingsPage() {
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Settings>('/settings') });
  const [v, setV] = useState<Record<string, string>>({});
  const { save, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const s = q.data;
  const val = { language: v.language ?? s.language, start: v.start ?? String(s.monthStartDay), name: v.name ?? s.householdName, rate: v.rate ?? (s.overdraftRate === null ? '' : String(+(s.overdraftRate * 100).toFixed(3))) };
  return (
    <>
      <PageTitle title={tr('Settings')} sub={tr('How your month, your groups and your numbers work')} />
      <form className="card" onSubmit={async e => {
        e.preventDefault();
        // the whole page is drawn from these, so start again with the new ones
        if (await save('/settings', { language: val.language, monthStartDay: Number(val.start), householdName: val.name, overdraftRate: val.rate === '' ? null : Number(val.rate) / 100 })) window.location.reload();
      }}>
        <h2 className="card-title">{tr('The basics')}</h2>
        <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={tr('Language')}><select className="input w-full" value={val.language} onChange={e => setV({ ...v, language: e.target.value })}><option value="en">English</option><option value="he">עברית</option></select></Field>
          <div><Field label={tr('The month starts on day')}><select className="input w-full" value={val.start} onChange={e => setV({ ...v, start: e.target.value })}>{Array.from({ length: 28 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></Field>
            <p className="mt-1 text-xs text-fg-subtle">{tr('Match it to your payday or your card billing day.')}</p></div>
          <div><Field label={tr('Overdraft interest, % a year')}><input className="input w-full" type="number" min={0} max={100} step="any" value={val.rate} onChange={e => setV({ ...v, rate: e.target.value })} /></Field>
            <p className="mt-1 text-xs text-fg-subtle">{tr('Leave empty to use a guess of 10%.')}</p></div>
          <Field label={tr('Household name (optional)')}><input className="input w-full" maxLength={60} value={val.name} onChange={e => setV({ ...v, name: e.target.value })} /></Field>
        </div>
        <button className="btn btn-primary mt-4" disabled={pending || app.demo}>{tr('Save')}</button>
        <SaveError error={error} />
      </form>
      <Groups start={s.groups} />
      <Rules />
    </>
  );
}
