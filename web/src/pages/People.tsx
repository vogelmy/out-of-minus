import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Account, type MembersData, type Overview } from '../api';
import { day, money } from '../format';
import { useMonth } from '../state';
import { ErrorBox, Loading, Money, PageTitle } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';
import { MemberAvatar } from '@/lib/visuals';

export default function People() {
  const { month } = useMonth();
  const m = useQuery({ queryKey: ['members', month], queryFn: () => api.get<MembersData>(`/members?month=${month}`) });
  const ov = useQuery({ queryKey: ['overview', month], queryFn: () => api.get<Overview>(`/overview?month=${month}`) });
  const manual = useQuery({ queryKey: ['manual'], queryFn: () => api.get<{ transactions: { id: string; date: string; description: string; amount: number; category: string | null }[] }>('/manual') });
  const { save, remove, error, pending } = useSave();
  if (m.isLoading || ov.isLoading) return <Loading />;
  if (m.error || !m.data || !ov.data) return <ErrorBox error={m.error} />;
  const owner = new Map(m.data.accounts.map(a => [a.account_id, a.member_id]));
  const spent = new Map(m.data.byMember.map(b => [b.member_id, b]));
  const accounts: Account[] = ov.data.accounts;

  return (
    <>
      <PageTitle title="People & entries" sub="Who owns each account, and cash or other spending the banks never see" />
      <div className="grid gap-4 md:grid-cols-2">
        {m.data.members.map(p => (
          <section key={p.id} className="card">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold"><MemberAvatar name={p.name} color={p.color} size={26} />{p.name}</div>
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Remove ${p.name}`} onClick={() => { if (confirm(`Remove ${p.name}?`)) remove(`/crud/members?id=${p.id}`); }}><Trash2 className="h-4 w-4" /></button>
            </div>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-fg-subtle">Spent this month</dt><dd><Money value={spent.get(p.id)?.spent ?? 0} /></dd></div>
              <div className="flex justify-between"><dt className="text-fg-subtle">Income this month</dt><dd><Money value={spent.get(p.id)?.income ?? 0} /></dd></div>
            </dl>
          </section>
        ))}
      </div>
      <section className="card mt-4">
        <h2 className="card-title">Whose account is it?</h2>
        <ul className="divide-y text-sm">
          {accounts.map(a => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><div className="truncate font-medium">{a.name}</div><div className="text-xs text-fg-subtle">{a.institution} · {a.type}</div></div>
              <select className="input w-40" aria-label={`Owner of ${a.name}`} value={owner.get(a.id) ?? ''} onChange={e => save('/crud/account_member', { account_id: a.id, member_id: Number(e.target.value) })}>
                <option value="" disabled>Not set</option>
                {m.data!.members.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t pt-4">
          <QuickForm pending={pending} fields={[{ name: 'name', label: 'Add a person', required: true, width: 'w-56' }]} onSubmit={v => save('/crud/members', { ...v, color: ['#6366f1', '#14b8a6', '#f59e0b', '#ec4899'][m.data!.members.length % 4] })} />
        </div>
      </section>
      <section className="card mt-4">
        <h2 className="card-title">Cash & manual entries</h2>
        <p className="mb-3 text-xs text-fg-subtle">Spending paid in cash or by someone else. Counted everywhere, but never treated as a bank balance.</p>
        <QuickForm pending={pending} fields={[
          { name: 'date', label: 'Date', type: 'date', required: true, width: 'w-40' },
          { name: 'description', label: 'What', required: true, width: 'w-52' },
          { name: 'amount', label: 'Amount (₪)', type: 'number', required: true, width: 'w-28' },
          { name: 'category', label: 'Category', width: 'w-40' },
        ]} onSubmit={v => save('/manual', { ...v, amount: Number(v.amount) })} />
        <ul className="mt-4 divide-y text-sm">
          {(manual.data?.transactions ?? []).map(t => (
            <li key={t.id} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1 truncate">{t.description} <span className="text-xs text-fg-subtle">{day(t.date)} · {t.category}</span></span><span className="num">{money(t.amount, true)}</span>
              <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label="Delete entry" onClick={() => remove(`/manual?id=${t.id}`)}><Trash2 className="h-4 w-4" /></button></li>
          ))}
        </ul>
        <SaveError error={error} />
      </section>
    </>
  );
}
