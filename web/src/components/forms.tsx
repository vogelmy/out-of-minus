import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';

/** Save / delete helper: refreshes every query afterwards and keeps the server's message (the demo is read-only). */
export function useSave() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: async (a: { method: 'POST' | 'DELETE'; path: string; body?: unknown }) =>
      a.method === 'POST' ? api.post(a.path, a.body ?? {}) : api.del(a.path),
    onSuccess: () => { setError(null); qc.invalidateQueries(); },
    onError: (e: Error) => setError(e.message),
  });
  return {
    error, pending: m.isPending,
    save: (path: string, body: unknown) => m.mutateAsync({ method: 'POST', path, body }).catch(() => undefined),
    remove: (path: string) => m.mutateAsync({ method: 'DELETE', path }).catch(() => undefined),
  };
}

export function SaveError({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-2 text-sm text-negative">{error}</p> : null;
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`block min-w-0 ${className}`}><span className="label">{label}</span>{children}</label>;
}

/** A small inline form: fields are described, values come back as strings. */
export function QuickForm({ fields, onSubmit, submitLabel = 'Add', pending }: {
  fields: { name: string; label: string; type?: string; placeholder?: string; options?: string[]; required?: boolean; width?: string }[];
  onSubmit: (v: Record<string, string>) => Promise<unknown> | void; submitLabel?: string; pending?: boolean;
}) {
  const [v, setV] = useState<Record<string, string>>({});
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async e => { e.preventDefault(); await onSubmit(v); setV({}); }}>
      {fields.map(f => (
        <Field key={f.name} label={f.label} className={f.width ?? 'w-40'}>
          {f.options ? (
            <select className="input w-full" required={f.required} value={v[f.name] ?? ''} onChange={e => setV({ ...v, [f.name]: e.target.value })}>
              <option value="">Choose…</option>{f.options.map(o => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <input className="input w-full" type={f.type ?? 'text'} step={f.type === 'number' ? 'any' : undefined} required={f.required} placeholder={f.placeholder}
              value={v[f.name] ?? ''} onChange={e => setV({ ...v, [f.name]: e.target.value })} />
          )}
        </Field>
      ))}
      <button type="submit" className="btn btn-primary" disabled={pending}>{submitLabel}</button>
    </form>
  );
}
