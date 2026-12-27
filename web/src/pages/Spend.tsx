import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, CreditCard, HeartHandshake, Search, ShieldCheck, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import { SaveError, useSave } from '@/components/forms';
import { api, type Accuracy, type Business, type EventTag, type InstallmentPlan, type Installments, type Member, type Tx } from '../api';
import { day, money } from '../format';
import { tr } from '../i18n';
import { useMonth } from '../state';
import { Empty, ErrorBox, Loading, Money, PageTitle, Progress } from '@/components/ui';
import { categoryIcon } from '@/lib/visuals';

/** How well the numbers can be trusted: card bills explained by card charges, own transfers paired. */
function AccuracyCard() {
  const q = useQuery({ queryKey: ['accuracy'], queryFn: () => api.get<Accuracy>('/accuracy') });
  const { save, error, pending } = useSave();
  if (!q.data || q.data.billsTotal === 0) return null;
  const a = q.data;
  const ok = a.billsExplained === a.billsTotal;
  return (
    <section className="card">
      <h2 className="card-title !justify-start gap-2">
        {ok ? <ShieldCheck className="h-4 w-4 text-positive" /> : <TriangleAlert className="h-4 w-4 text-amber-500" />} {tr('Accuracy check')}
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        <b>{a.billsExplained}</b> of <b>{a.billsTotal}</b> card bills are explained by card charges, so nothing is counted twice.
        {' '}<b>{a.transfersPaired}</b> transfers between your own accounts were matched and left out of spending.
      </p>
      {a.unexplained.length > 0 && (
        <div className="mt-3 border-t pt-3">
          <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">Bills nothing explains ({money(a.unexplainedAmount)}){'. '}They may be hiding real spending.</div>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={a.counting} disabled={pending}
            onChange={e => save('/settings', { countUnexplainedBills: e.target.checked })} /> {tr('Count these as spending')}</label>
          <SaveError error={error} />
          <ul className="mt-1 divide-y text-sm">
            {a.unexplained.map(u => <li key={u.id} className="flex justify-between py-1.5"><span>{u.description} <span className="text-fg-subtle">· {day(u.date)}</span></span><Money value={u.amount} /></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

function PlanList({ plans }: { plans: InstallmentPlan[] }) {
  return (
      <ul className="mt-3 space-y-3">
        {plans.map(p => (
          <li key={p.description + p.account}>
            <div className="mb-1 flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{p.description}</span>
              <span className="num shrink-0 text-xs text-fg-subtle">{p.paid}/{p.total} · {money(p.installment)} each</span>
            </div>
            <Progress value={p.paid} max={p.total} />
            <div className="mt-1 text-xs text-fg-subtle">{money(p.remainingAmount)} left{p.nextCharge ? ` · next around ${day(p.nextCharge)}` : ''}</div>
          </li>
        ))}
      </ul>
  );
}

/** Purchases being paid off in instalments. Donations are kept apart in MaaserCard. */
function InstallmentsCard({ d }: { d: Installments }) {
  if (d.plans.length === 0) return null;
  return (
    <section className="card">
      <h2 className="card-title !justify-start gap-2"><CreditCard className="h-4 w-4 text-primary" /> {tr('Installment plans')}</h2>
      <p className="mt-1 text-sm text-fg-muted">{money(d.monthlyCommitment)} a month committed · {money(d.totalRemaining)} still to pay</p>
      <PlanList plans={d.plans} />
    </section>
  );
}

/** Maaser and donations: a standing commitment you chose, so it is shown on its own and never framed as debt to clear. */
function MaaserCard({ d }: { d: Installments['maaser'] }) {
  if (d.givenThisMonth === 0 && d.monthlyAverage === 0 && d.plans.length === 0) return null;
  return (
    <section className="card border-teal-500/25 bg-teal-500/5">
      <h2 className="card-title !justify-start gap-2"><HeartHandshake className="h-4 w-4 text-teal-600 dark:text-teal-400" /> {tr('Maaser & donations')}</h2>
      <p className="mt-1 text-sm text-fg-muted">
        <b>{money(d.givenThisMonth)}</b> given this month · usual month <b>{money(d.monthlyAverage)}</b>
      </p>
      {d.plans.length > 0 && (
        <>
          <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Pledges paid in instalments</div>
          <PlanList plans={d.plans} />
          <p className="mt-2 text-xs text-fg-subtle">{money(d.monthlyCommitment)} a month pledged · {money(d.totalRemaining)} left to give</p>
        </>
      )}
    </section>
  );
}

function PlansRow() {
  const q = useQuery({ queryKey: ['installments'], queryFn: () => api.get<Installments>('/installments') });
  if (!q.data) return null;
  return <><InstallmentsCard d={q.data} /><MaaserCard d={q.data.maaser} /></>;
}

/** Tag a transaction to an event, mark it as business, or give it to a person. */
function RowTools({ id }: { id: string }) {
  const tags = useQuery({ queryKey: ['events', null], queryFn: () => api.get<{ events: EventTag[] }>('/events') });
  const biz = useQuery({ queryKey: ['businesses'], queryFn: () => api.get<{ businesses: Business[] }>('/businesses') });
  const people = useQuery({ queryKey: ['crud-members'], queryFn: () => api.get<{ rows: Member[] }>('/crud/members') });
  const { save, error } = useSave();
  return (
    <div className="mt-2 flex w-full flex-wrap items-center gap-2 border-t pt-2 text-xs">
      <select className="input h-8 w-auto" aria-label="Add to event" defaultValue="" onChange={e => e.target.value && save('/events/attach', { tag_id: Number(e.target.value), txn_id: id })}>
        <option value="">Add to event…</option>{tags.data?.events.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <select className="input h-8 w-auto" aria-label="Business" defaultValue="" onChange={e => save('/txn-meta', { id, business_id: e.target.value === 'none' ? null : Number(e.target.value) })}>
        <option value="" disabled>Business…</option><option value="none">Not business</option>{biz.data?.businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <select className="input h-8 w-auto" aria-label="Person" defaultValue="" onChange={e => save('/txn-meta', { id, member_id: e.target.value === 'none' ? null : Number(e.target.value) })}>
        <option value="" disabled>Whose?</option><option value="none">Account owner</option>{people.data?.rows.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <SaveError error={error} />
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { transfer: 'Own transfer', card_payment: 'Card payment' };

const MAASER = ['Charity', 'Institutions'];

function badge(r: Tx): string | null {
  if (!r.excluded && r.category && MAASER.includes(r.category)) return 'Giving';
  if (r.kind && KIND_LABEL[r.kind]) return KIND_LABEL[r.kind];
  if (r.excluded) return r.exclude_reason === 'lending' ? 'Lending' : r.exclude_reason === 'card_bill' ? 'Card bill' : r.exclude_reason === 'loan_draw' ? 'Loan draw' : 'Not counted';
  return null;
}

export default function Spend() {
  const { month } = useMonth();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [moved, setMoved] = useState(false);
  const [member, setMember] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const people = useQuery({ queryKey: ['crud-members'], queryFn: () => api.get<{ rows: Member[] }>('/crud/members') });
  const tx = useQuery({
    queryKey: ['tx', month, q, category, moved, member],
    queryFn: () => api.get<{ transactions: Tx[] }>(`/transactions?month=${month}&limit=300${moved ? '&all=1' : ''}${member ? `&member=${member}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}${category ? `&category=${encodeURIComponent(category)}` : ''}`),
  });
  if (tx.error) return <ErrorBox error={tx.error} />;
  const rows = tx.data?.transactions ?? [];
  const cats = [...new Set(rows.map(r => r.category).filter(Boolean))].sort() as string[];
  const out = rows.filter(r => r.amount < 0 && !r.excluded).reduce((s, r) => s + r.amount, 0);

  return (
    <>
      <PageTitle title={tr('Spending')} sub={tr('{n} transactions', { n: rows.length })} />
      <div className="mb-4 grid gap-4 lg:grid-cols-2"><AccuracyCard /><PlansRow /></div>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
          <input className="input w-full ps-9" placeholder={tr('Search description')} aria-label={tr('Search description')} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={category} onChange={e => setCategory(e.target.value)} aria-label="Category">
          <option value="">{tr('All categories')}</option>
          {cats.map(c => <option key={c} value={c}>{tr(c)}</option>)}
        </select>
        {(people.data?.rows.length ?? 0) > 0 && (
          <select className="input w-auto" value={member} onChange={e => setMember(e.target.value)} aria-label="Person">
            <option value="">{tr('Everyone')}</option>{people.data!.rows.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 self-center text-sm text-fg-muted">
          <input type="checkbox" checked={moved} onChange={e => setMoved(e.target.checked)} /> {tr('Show money moved (bills, transfers)')}
        </label>
        <div className="ms-auto self-center text-sm text-fg-subtle">{tr('Spent:')} <Money value={out} className="font-semibold text-fg" /></div>
      </div>
      {tx.isLoading ? <Loading /> : rows.length === 0 ? <Empty>{tr('No transactions match.')}</Empty> : (
        <div className="card p-0">
          <ul className="divide-y">
            {rows.map(r => {
              const Icon = r.kind === 'transfer' ? ArrowLeftRight : r.kind === 'card_payment' ? CreditCard : categoryIcon(r.category);
              const b = badge(r);
              return (
                <li key={r.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm ${r.excluded ? 'opacity-60' : ''}`}>
                  <span className="icon-tile h-8 w-8 shrink-0"><Icon /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate font-medium">{r.description}</span>{b && <span className="chip shrink-0">{tr(b)}</span>}</div>
                    <div className="truncate text-xs text-fg-subtle">
                      {day(r.date)} · {tr(r.category ?? 'Uncategorized')} · {r.account_name}
                      {r.installment_total ? ` · ${tr('payment {a}/{b}', { a: r.installment_number ?? '?', b: r.installment_total })}` : ''}{r.pending ? ` · ${tr('pending')}` : ''}
                    </div>
                  </div>
                  <Money value={r.amount} colored={!r.excluded} cents />
                  <button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label="Tag, business or person" aria-expanded={editing === r.id} onClick={() => setEditing(editing === r.id ? null : r.id)}><SlidersHorizontal className="h-4 w-4" /></button>
                  {editing === r.id && <RowTools id={r.id} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
