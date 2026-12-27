import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Policy } from '../api';
import { day, money } from '../format';
import { ErrorBox, Loading, PageTitle, Stat } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

export default function Insurance() {
  const q = useQuery({ queryKey: ['policies'], queryFn: () => api.get<{ policies: Policy[]; monthly: number }>('/policies') });
  const { save, remove, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const { policies, monthly } = q.data;
  const actual = policies.reduce((s, p) => s + (p.actualYear ?? 0), 0);
  return (
    <>
      <PageTitle title="Insurance" sub="Each policy is matched to the charges that pay for it, so you can see what it really costs" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat index={0} label="Premiums per month" value={monthly} />
        <Stat index={1} label="Paid in the last 12 months" value={actual} />
        <Stat index={2} label="Policies" value={String(policies.length)} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {policies.map(p => {
          const missing = p.match_pattern && p.charges === 0;
          const diff = p.actualYear != null && p.premium_monthly ? p.actualYear - p.premium_monthly * 12 : null;
          return (
            <section key={p.id} className="card">
              <div className="flex items-start justify-between gap-3">
                <div><div className="font-semibold">{p.name}</div><div className="text-xs text-fg-subtle">{p.provider}{p.type ? ` · ${p.type}` : ''}</div></div>
                <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Delete ${p.name}`} onClick={() => { if (confirm(`Delete ${p.name}?`)) remove(`/crud/policies?id=${p.id}`); }}><Trash2 className="h-4 w-4" /></button>
              </div>
              {p.coverage && <p className="mt-1 text-sm text-fg-muted">{p.coverage}</p>}
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-fg-subtle">Premium</dt><dd className="num">{money(p.premium_monthly)} / month</dd></div>
                <div className="flex justify-between"><dt className="text-fg-subtle">Actually paid (12 months)</dt><dd className="num">{p.actualYear != null ? money(p.actualYear) : '—'}</dd></div>
                {p.renewal_date && <div className="flex justify-between"><dt className="text-fg-subtle">Renews</dt><dd>{day(p.renewal_date)}{p.daysToRenewal != null && p.daysToRenewal >= 0 ? ` (${p.daysToRenewal} days)` : ''}</dd></div>}
              </dl>
              {missing && <p className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-300">No charges match "{p.match_pattern}" in the last year. Check it is still being paid.</p>}
              {diff != null && Math.abs(diff) > 50 && !missing && <p className="mt-2 text-xs text-fg-subtle">{diff > 0 ? `Costs ${money(diff)} more a year than the listed premium.` : `Costs ${money(-diff)} less a year than listed.`}</p>}
              {p.notes && <p className="mt-2 text-xs text-fg-subtle">{p.notes}</p>}
            </section>
          );
        })}
      </div>
      <section className="card mt-4">
        <h2 className="card-title">Add a policy</h2>
        <QuickForm pending={pending} fields={[
          { name: 'name', label: 'Name', required: true, width: 'w-44' },
          { name: 'type', label: 'Type', options: ['home', 'life', 'health', 'car', 'other'], width: 'w-32' },
          { name: 'provider', label: 'Insurer', width: 'w-36' },
          { name: 'premium_monthly', label: 'Premium (₪/month)', type: 'number', width: 'w-36' },
          { name: 'match_pattern', label: 'Charge looks like', placeholder: 'text in the description', width: 'w-48' },
          { name: 'renewal_date', label: 'Renews', type: 'date', width: 'w-40' },
        ]} onSubmit={v => save('/crud/policies', { ...v, premium_monthly: v.premium_monthly ? Number(v.premium_monthly) : undefined })} />
        <SaveError error={error} />
      </section>
    </>
  );
}
