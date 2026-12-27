import { useEffect, useMemo, useRef, type ComponentType, type ReactNode } from 'react';
import { animate, motion, useInView, useReducedMotion } from 'motion/react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { money } from '../format';
import { cn } from '@/lib/utils';

/** A number that counts up when it first appears and glides to new values. */
export function AnimatedNumber({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const last = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce || !inView) { el.textContent = format(value); if (reduce) last.current = value; return; }
    const controls = animate(last.current, value, {
      duration: last.current === 0 ? 0.9 : 0.5, ease: [0.22, 1, 0.36, 1],
      onUpdate: v => { el.textContent = format(v); },
    });
    last.current = value;
    return () => controls.stop();
  }, [value, inView, reduce, format]);
  return <span ref={ref} className={className}>{format(value)}</span>;
}

export function Money({ value, cents, colored, animated, className = '' }: {
  value: number | null | undefined; cents?: boolean; colored?: boolean; animated?: boolean; className?: string;
}) {
  const color = colored && value != null ? (value < 0 ? 'text-negative' : value > 0 ? 'text-positive' : '') : '';
  const fmt = useMemo(() => (n: number) => money(n, cents), [cents]);
  if (animated && value != null) return <AnimatedNumber value={value} format={fmt} className={`num ${color} ${className}`} />;
  return <span className={`num ${color} ${className}`}>{money(value, cents)}</span>;
}

type Tone = 'good' | 'bad' | 'warn';
const TONE_TEXT: Record<Tone, string> = { good: 'text-positive', bad: 'text-negative', warn: 'text-amber-600 dark:text-amber-400' };
const TONE_TILE: Record<Tone, string> = { good: 'var(--positive)', bad: 'var(--negative)', warn: 'var(--chart-3)' };

/** KPI card with an optional icon tile, sparkline and delta chip. */
export function Stat({ label, value, hint, tone, icon: Icon, index = 0, delta }: {
  label: string; value: ReactNode | number; hint?: ReactNode; tone?: Tone; index?: number;
  icon?: ComponentType<{ className?: string }>;
  delta?: { value: number; positiveIsGood?: boolean };
}) {
  const tile = tone ? TONE_TILE[tone] : 'var(--primary)';
  const deltaGood = delta ? (delta.value >= 0) === (delta.positiveIsGood ?? true) : false;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      className="card card-hover relative flex min-w-0 flex-col overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -end-10 -top-12 h-32 w-32 rounded-full opacity-60 blur-2xl"
        style={{ background: `color-mix(in oklab, ${tile} 16%, transparent)` }} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 text-xs font-medium leading-4 text-fg-subtle">{label}</div>
        {Icon && <span className="icon-tile -mt-0.5 h-8 w-8" style={{ ['--tile' as string]: tile }}><Icon /></span>}
      </div>
      <div className={cn('relative mt-1.5 min-w-0 text-xl font-bold leading-7 tracking-tight sm:text-[1.625rem] sm:leading-8', tone && TONE_TEXT[tone])}>
        {typeof value === 'number' ? <Money value={value} animated /> : value}
      </div>
      <div className="relative mt-auto pt-2 text-xs leading-relaxed text-fg-subtle">
        {delta && (
          <span className={cn('me-1.5 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold',
            deltaGood ? 'bg-positive/10 text-positive' : 'bg-negative/10 text-negative')}>
            {delta.value >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            <span className="num">{Math.abs(Math.round(delta.value * 100))}%</span>
          </span>
        )}
        {hint}
      </div>
    </motion.div>
  );
}

export function Progress({ value, max, status, className }: { value: number; max: number; status?: string; className?: string }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = status === 'over' ? 'from-rose-500 to-rose-400' : status === 'warning' ? 'from-amber-500 to-amber-300' : 'from-[var(--chart-1)] to-[var(--chart-5)]';
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)} role="presentation">
      <motion.div className={`h-full rounded-full bg-gradient-to-r ${color}`} initial={{ width: 0 }}
        animate={{ width: `${w}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
    </div>
  );
}

export function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-delayed-in space-y-4">
      <span className="sr-only">Loading…</span>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="card space-y-3"><div className="skeleton h-3 w-20" /><div className="skeleton h-7 w-28" /><div className="skeleton h-3 w-32" /></div>
        ))}
      </div>
      <div className="card space-y-3"><div className="skeleton h-4 w-40" /><div className="skeleton h-48 w-full" /></div>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div role="alert" className="card border-rose-200 bg-rose-50/60 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
      Error: {String((error as Error)?.message ?? error)}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card py-10 text-center text-sm text-fg-subtle">{children}</div>;
}

export function PageTitle({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-fg-subtle">{sub}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, onChange, options }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[];
}) {
  return (
    <div className="seg" role="group">
      {options.map(o => (
        <button key={String(o.value)} type="button" className="seg-item" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId="seg-pill" className="seg-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}
