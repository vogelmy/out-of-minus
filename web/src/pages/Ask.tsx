import { useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../api';
import { PageTitle } from '@/components/ui';

interface Change { name: string; input: unknown; text: string; state?: string }
interface Msg { role: 'user' | 'assistant'; text: string; changes?: Change[] }
const IDEAS = ['How much did we spend on groceries last month?', 'What are my biggest recurring charges?', 'Can I afford a 600 shekel purchase?'];

export default function Ask() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  async function send(content: string) {
    const q = content.trim();
    if (!q || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', text: q }];
    setMsgs(next); setText(''); setBusy(true);
    try {
      const r = await api.post<{ reply?: string; error?: string; changes?: Change[] }>('/chat', { message: q, history: msgs.map(m => ({ role: m.role, content: m.text })) });
      setMsgs([...next, { role: 'assistant', text: r.reply ?? r.error ?? 'No answer.', changes: r.changes }]);
    } catch (e) {
      setMsgs([...next, { role: 'assistant', text: `Error: ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }

  async function confirm(at: number, n: number) {
    const mark = (state: string) => setMsgs(all => all.map((m, i) => i !== at ? m : { ...m, changes: m.changes?.map((c, k) => k === n ? { ...c, state } : c) }));
    const c = msgs[at].changes![n];
    mark('…');
    try { await api.post('/chat/apply', { name: c.name, input: c.input }); mark('Done'); }
    catch (e) { mark(`Not changed: ${(e as Error).message}`); }
  }

  return (
    <>
      <PageTitle title="Ask" sub="Ask in plain language. It can suggest changes to budgets, debts and rules. Nothing changes until you confirm." />
      <div className="card flex min-h-[55vh] flex-col">
        <div className="flex-1 space-y-3">
          {msgs.length === 0 && (
            <div className="flex flex-wrap gap-2">
              {IDEAS.map(i => <button key={i} type="button" className="chip hover:bg-muted" onClick={() => send(i)}>{i}</button>)}
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>{m.text}
                {m.changes?.map((c, n) => (
                  <div key={n} className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                    <span>{c.text}</span>
                    {c.state ? <span className="text-fg-subtle">{c.state}</span> : <button type="button" className="btn btn-primary" onClick={() => confirm(i, n)}>Confirm</button>}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {busy && <div className="text-sm text-fg-subtle">Thinking…</div>}
          <div ref={end} />
        </div>
        <form className="mt-4 flex gap-2" onSubmit={e => { e.preventDefault(); send(text); }}>
          <input className="input flex-1" placeholder="Ask about your money…" value={text} onChange={e => setText(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-icon" disabled={busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></button>
        </form>
      </div>
    </>
  );
}
