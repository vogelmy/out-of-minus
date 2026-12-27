import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, PauseCircle, TriangleAlert } from 'lucide-react';
import { tr } from '../i18n';
import { api, type ProviderHealth } from '../api';

function ago(iso: string | null): string {
  if (!iso) return tr('never');
  const h = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  if (h < 1) return tr('under an hour ago');
  if (h < 48) return tr('{n} h ago', { n: Math.round(h) });
  return tr('{n} days ago', { n: Math.round(h / 24) });
}

const WHY: Record<string, string> = {
  CHANGE_PASSWORD: 'the site wants a new password',
  INVALID_PASSWORD: 'password rejected',
  LOGIN_FAILED: 'sign-in failed, check the password',
  ACCOUNT_BLOCKED: 'account locked',
  NO_BROWSER: 'no Chrome or Edge found',
  TIMEOUT: 'the site was too slow',
  SYNC_FAILED: 'the sync could not run',
};

/** One row per bank / card: green when the last scrape worked, red when it is failing or paused. */
export function ConnectionHealth() {
  const q = useQuery({ queryKey: ['providers'], queryFn: () => api.get<ProviderHealth[]>('/providers'), staleTime: 60_000 });
  if (!q.data || q.data.length === 0) return null;
  const stale = (p: ProviderHealth) => !p.last_ok || Date.now() - new Date(p.last_ok).getTime() > 72 * 3_600_000;
  const bad = q.data.filter(p => p.fails > 0 || p.paused || stale(p));

  return (
    <section className={`card mt-4 ${bad.length ? 'border-red-500/40' : ''}`}>
      <h2 className="card-title">
        {tr('Connections')} {bad.length ? <span className="ms-2 text-sm font-semibold text-red-600">{tr('{n} need attention', { n: bad.length })}</span> : <span className="ms-2 text-sm font-normal text-fg-muted">{tr('all working')}</span>}
      </h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {q.data.map(p => {
          const isBad = p.fails > 0 || p.paused || stale(p);
          const Icon = p.paused ? PauseCircle : isBad ? TriangleAlert : CheckCircle2;
          return (
            <li key={p.provider} className="flex items-start gap-2 text-sm">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${isBad ? 'text-red-600' : 'text-emerald-600'}`} aria-hidden />
              <div>
                <div className="font-medium">{p.name}{p.paused ? ` (${tr('paused')})` : ''}</div>
                <div className="text-fg-muted">
                  {tr('Last good sync {t}', { t: ago(p.last_ok) })}
                  {p.fails > 0 && <> · {tr('failed {n}×', { n: p.fails })} {p.last_error ? `(${tr(WHY[p.last_error] ?? p.last_error)})` : ''}</>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
