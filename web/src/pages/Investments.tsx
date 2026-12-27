import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, type Investments as Inv } from '../api';
import { money } from '../format';
import { ErrorBox, Loading, Money, PageTitle, Stat } from '@/components/ui';
import { QuickForm, SaveError, useSave } from '@/components/forms';

export default function Investments() {
  const q = useQuery({ queryKey: ['investments'], queryFn: () => api.get<Inv>('/investments') });
  const { save, remove, error, pending } = useSave();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={q.error} />;
  const d = q.data;
  return (
    <>
      <PageTitle title="Investments" sub="Stock holdings at live prices. Only the ticker symbol is ever sent to look up a price." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat index={0} label="Portfolio value" value={d.total} />
        <Stat index={1} label="Cost" value={d.cost} />
        <Stat index={2} label="Gain" value={d.gain ?? 0} tone={(d.gain ?? 0) >= 0 ? 'good' : 'bad'} hint={d.cost ? `${(((d.gain ?? 0) / d.cost) * 100).toFixed(1)}%` : undefined} />
      </div>
      <section className="card mt-4">
        <div className="scroll-x">
          <table className="table">
            <thead><tr><th>Symbol</th><th className="text-end">Shares</th><th className="text-end">Price</th><th className="text-end">Value</th><th className="text-end">Gain</th><th /></tr></thead>
            <tbody>
              {d.holdings.map(h => (
                <tr key={h.id}>
                  <td><div className="font-semibold">{h.symbol}</div><div className="text-xs text-fg-subtle">{h.name}{h.live ? '' : ' · no live price'}</div></td>
                  <td className="num text-end">{h.quantity}</td>
                  <td className="num text-end">{h.price.toLocaleString('en-US', { maximumFractionDigits: 2 })} {h.priceCurrency}</td>
                  <td className="text-end"><Money value={h.valueIls} /></td>
                  <td className="text-end">{h.gain != null ? <><Money value={h.gain} colored /><div className="text-xs text-fg-subtle">{((h.gainPct ?? 0) * 100).toFixed(1)}%</div></> : '—'}</td>
                  <td className="text-end"><button type="button" className="btn-ghost btn-icon text-fg-subtle" aria-label={`Remove ${h.symbol}`} onClick={() => { if (confirm(`Remove ${h.symbol}?`)) remove(`/crud/holdings?id=${h.id}`); }}><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-fg-subtle">Values are in shekels at an approximate exchange rate: {money(d.usdRate, true)} per dollar.</p>
      </section>
      <section className="card mt-4">
        <h2 className="card-title">Add a holding</h2>
        <QuickForm pending={pending} fields={[
          { name: 'symbol', label: 'Ticker', placeholder: 'VOO', required: true, width: 'w-28' },
          { name: 'quantity', label: 'Shares', type: 'number', required: true, width: 'w-28' },
          { name: 'buy_price', label: 'Bought at', type: 'number', width: 'w-28' },
          { name: 'currency', label: 'Currency', options: ['USD', 'ILS', 'EUR'], width: 'w-28' },
          { name: 'manual_price', label: 'Fixed price (optional)', type: 'number', width: 'w-36' },
        ]} onSubmit={v => save('/crud/holdings', { ...v, symbol: v.symbol.toUpperCase(), quantity: Number(v.quantity), buy_price: v.buy_price ? Number(v.buy_price) : undefined, manual_price: v.manual_price ? Number(v.manual_price) : undefined, currency: v.currency || 'USD' })} />
        <SaveError error={error} />
      </section>
    </>
  );
}
