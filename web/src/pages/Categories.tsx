import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { api, type Categories as Cats } from '../api';
import { money } from '../format';
import { ErrorBox, Loading, PageTitle } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';
import { categoryIcon } from '@/lib/visuals';

export default function Categories() {
  const q = useQuery({ queryKey: ['categories'], queryFn: () => api.get<Cats>('/categories') });
  const { save, error, pending } = useSave();
  const [editing, setEditing] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const names = q.data.categories.map(c => c.category).filter(Boolean);

  return (
    <>
      <PageTitle title="Categories" sub="Rename or merge categories, and teach the app how to file a merchant. Last 12 months." />
      <section className="card">
        <ul className="divide-y text-sm">
          {q.data.categories.map(c => {
            const Icon = categoryIcon(c.category);
            return (
              <li key={c.category ?? 'none'} className="flex items-center gap-3 py-2.5">
                <Icon className="h-4 w-4 shrink-0 text-fg-subtle" />
                <div className="min-w-0 flex-1">
                  {editing === c.category ? (
                    <form className="flex items-center gap-2" onSubmit={async e => {
                      e.preventDefault();
                      const to = String(new FormData(e.currentTarget).get('to') ?? '').trim();
                      if (to && to !== c.category) await save('/categories', { action: 'rename', from: c.category, to });
                      setEditing(null);
                    }}>
                      <input name="to" list="cat-names" className="input h-8 w-56" defaultValue={c.category} autoFocus aria-label="New name or category to merge into" />
                      <button type="submit" className="btn btn-sm btn-primary">Save</button>
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  ) : <><div className="truncate font-medium">{c.category ?? 'Uncategorized'}</div><div className="text-xs text-fg-subtle">{c.n} transactions{c.budget ? ` · budget ${money(c.budget)}` : ''}</div></>}
                </div>
                <div className="num w-24 text-end">{money(c.spend)}</div>
                {c.category && editing !== c.category && <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Rename ${c.category}`} onClick={() => setEditing(c.category)}><Pencil className="h-4 w-4" /></button>}
              </li>
            );
          })}
        </ul>
        <datalist id="cat-names">{names.map(n => <option key={n} value={n} />)}</datalist>
        <p className="mt-3 text-xs text-fg-subtle">Typing the name of an existing category merges into it, keeping the larger budget.</p>
        <SaveError error={error} />
      </section>
      <section className="card mt-4">
        <h2 className="card-title">Merchant rules</h2>
        <p className="mb-3 text-xs text-fg-subtle">Anything whose description contains the text is filed under that category, now and when it syncs again.</p>
        <QuickForm pending={pending} fields={[
          { name: 'pattern', label: 'Description contains', required: true, width: 'w-56' },
          { name: 'category', label: 'File under', options: names, required: true, width: 'w-48' },
        ]} onSubmit={v => save('/categories', { action: 'rule', ...v })} submitLabel="Add rule" />
        <ul className="mt-4 divide-y text-sm">
          {q.data.rules.slice(0, 30).map(r => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{r.pattern} <span className="text-fg-subtle">→ {r.category}</span></span>
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label="Delete rule" onClick={() => save('/categories', { action: 'delete_rule', id: r.id })}><Trash2 className="h-4 w-4" /></button></li>
          ))}
        </ul>
      </section>
    </>
  );
}
