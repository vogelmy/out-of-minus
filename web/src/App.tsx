import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  ArrowLeftRight, Bell, Briefcase, CalendarCheck, ChartCandlestick, ChartColumn, ChevronLeft, ChevronRight, HandCoins, Home, Layers,
  Flag, Lightbulb, LogOut, Menu, MessageCircle, PieChart, PiggyBank, ListChecks, Settings, ShieldCheck, Sun, Tags, TrendingUp, Umbrella, Users, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from './api';
import { app } from './household';
import { currentMonth, monthName, shiftMonth } from './format';
import { tr } from './i18n';
import { useMonth } from './state';
import Dashboard from './pages/Dashboard';
import Budget from './pages/Budget';
import Spend from './pages/Spend';
import Trends from './pages/Trends';
import Save from './pages/Save';
import Review from './pages/Review';
import Income from './pages/Income';
import Ask from './pages/Ask';
import Cashflow from './pages/Cashflow';
import Fixed from './pages/Fixed';
import Plan from './pages/Plan';
import Family from './pages/Family';
import Simple from './pages/Simple';
import SettingsPage from './pages/SettingsPage';
import NetWorth from './pages/NetWorth';
import Savings from './pages/Savings';
import Investments from './pages/Investments';
import Pension from './pages/Pension';
import Insurance from './pages/Insurance';
import Insights, { dismissed } from './pages/Insights';
import Categories from './pages/Categories';
import Events from './pages/Events';
import Businesses from './pages/Businesses';
import People from './pages/People';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/kit/tooltip';
import { cn } from '@/lib/utils';

const NAV: { to: string; label: string; icon: LucideIcon; section?: string }[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/plan', label: 'Debt-free plan', icon: Flag },
  { to: '/family', label: 'Family view', icon: Users },
  { to: '/simple', label: 'Simple view', icon: Sun },
  { to: '/spend', label: 'Spending', icon: ArrowLeftRight, section: 'Money' },
  { to: '/fixed', label: 'Fixed this month', icon: CalendarCheck },
  { to: '/budget', label: 'Budget', icon: PieChart },
  { to: '/trends', label: 'Trends', icon: ChartColumn },
  { to: '/cashflow', label: 'Cash flow', icon: TrendingUp },
  { to: '/insights', label: 'Insights & alerts', icon: Lightbulb, section: 'Plan' },
  { to: '/save', label: 'Ways to save', icon: PiggyBank },
  { to: '/review', label: 'Review', icon: ListChecks },
  { to: '/events', label: 'Events & tags', icon: Tags },
  { to: '/income', label: 'Income', icon: HandCoins },
  { to: '/networth', label: 'Net worth', icon: Wallet, section: 'Wealth' },
  { to: '/savings', label: 'Savings goals', icon: PiggyBank },
  { to: '/investments', label: 'Investments', icon: ChartCandlestick },
  { to: '/pension', label: 'Pension & funds', icon: Umbrella },
  { to: '/insurance', label: 'Insurance', icon: ShieldCheck },
  { to: '/businesses', label: 'Businesses', icon: Briefcase, section: 'Setup' },
  { to: '/categories', label: 'Categories', icon: Layers },
  { to: '/people', label: 'People & entries', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/ask', label: 'Ask', icon: MessageCircle },
];

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    cb => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function BrandMark() {
  return (
    <span aria-hidden className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[0.625rem] text-sm font-bold text-white shadow-lg shadow-indigo-500/30"
      style={{ background: 'linear-gradient(135deg, var(--chart-6), var(--chart-1) 55%, var(--chart-5))' }}>
      <span className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.45),transparent_55%)]" />
      <span className="relative">₪</span>
    </span>
  );
}

function MonthPicker() {
  const { month, setMonth } = useMonth();
  const isNow = month === currentMonth();
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="btn-ghost btn-icon" aria-label={tr('Previous month')} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></button>
      <button type="button" className="text-center text-sm font-semibold sm:min-w-32" onClick={() => setMonth(currentMonth())} title={tr('Jump to this month')}>{monthName(month)}</button>
      <button type="button" className="btn-ghost btn-icon" aria-label={tr('Next month')} disabled={isNow} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4 rtl:rotate-180" /></button>
    </div>
  );
}

export default function App() {
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();
  const isTabletUp = useMediaQuery('(min-width: 768px)');
  const isRail = useMediaQuery('(min-width: 768px) and (max-width: 1023px)');
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: () => api.get<{ alerts: { id: string; severity: string }[] }>('/alerts') });
  const unseen = (alerts.data?.alerts ?? []).filter(a => !dismissed().includes(a.id) && a.severity !== 'info').length;
  const drawerMode = !isTabletUp;
  const current = NAV.find(n => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)));

  useEffect(() => { if (isTabletUp) setNavOpen(false); }, [isTabletUp]);
  useEffect(() => {
    if (!navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawer.current?.querySelector<HTMLElement>('a[aria-current="page"], a')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNavOpen(false); };
    document.addEventListener('keydown', onKey);
    const button = menuButton.current;
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); button?.focus({ preventScroll: true }); };
  }, [navOpen]);

  return (
    <div className="min-h-dvh md:flex">
      <div aria-hidden onClick={() => setNavOpen(false)}
        className={`fixed inset-0 z-40 bg-[oklch(0.2_0.04_272/0.5)] backdrop-blur-[2px] transition-opacity duration-(--duration-slow) ease-(--ease-out) md:hidden ${navOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />

      <aside ref={drawer} id="app-nav" aria-label="Main navigation"
        role={drawerMode ? 'dialog' : undefined} aria-modal={drawerMode && navOpen ? true : undefined}
        inert={drawerMode && !navOpen}
        className={cn('fixed inset-y-0 start-0 z-50 flex w-[min(18rem,86vw)] flex-col bg-sidebar text-sidebar-foreground',
          'max-md:transition-[translate,box-shadow] max-md:duration-(--duration-slow) max-md:ease-(--ease-out) motion-transform',
          navOpen ? 'translate-x-0 shadow-(--shadow-overlay)' : '-translate-x-full rtl:translate-x-full',
          'md:sticky md:top-0 md:z-auto md:h-dvh md:w-(--rail-w) md:shrink-0 md:translate-x-0 md:rtl:translate-x-0 lg:w-(--sidebar-w)')}>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-70"
          style={{ background: 'radial-gradient(120% 80% at 50% 0%, color-mix(in oklab, var(--chart-1) 30%, transparent), transparent 70%)' }} />

        <div className="relative flex h-(--header-h) shrink-0 items-center gap-2.5 px-4 pt-[env(safe-area-inset-top)] md:justify-center md:px-0 lg:justify-start lg:px-5">
          <BrandMark />
          <span className="truncate text-[0.9375rem] font-bold tracking-tight text-white md:max-lg:sr-only">{tr('Out of Minus')}</span>
          <button type="button" className="btn-ghost btn-icon ms-auto text-sidebar-foreground hover:bg-sidebar-accent hover:text-white md:hidden" aria-label={tr('Close menu')} onClick={() => setNavOpen(false)}><X /></button>
        </div>

        <nav className="relative flex-1 overflow-y-auto px-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:max-lg:overflow-visible lg:px-3">
          <ul className="space-y-0.5">
            {NAV.filter(n => n.to !== '/ask' || app.chat).map(n => {
              const Icon = n.icon;
              const body = (isActive: boolean) => (
                <>
                  {isActive && (
                    <motion.span layoutId="nav-active" aria-hidden transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-sidebar-accent shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                      <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-gradient-to-b from-[var(--chart-5)] to-[var(--chart-6)]" />
                    </motion.span>
                  )}
                  <Icon className={cn('relative h-[1.1rem] w-[1.1rem] shrink-0 transition-[color,transform] duration-(--duration-base) group-hover:scale-110',
                    isActive ? 'text-sidebar-primary' : 'text-sidebar-muted group-hover:text-sidebar-foreground')} />
                  <span className="relative flex-1 truncate md:max-lg:sr-only">{tr(n.label)}</span>
                </>
              );
              const cls = (isActive: boolean) => cn('group relative flex h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-(--duration-fast)',
                'md:h-10 md:justify-center md:px-0 lg:h-9 lg:justify-start lg:px-2.5',
                isActive ? 'font-semibold text-white' : 'text-sidebar-foreground hover:bg-white/[0.05] hover:text-white');
              const link = <NavLink to={n.to} end={n.to === '/'} onClick={() => setNavOpen(false)} className={({ isActive }) => cls(isActive)}>{({ isActive }) => body(isActive)}</NavLink>;
              return (
                <li key={n.to}>
                  {n.section && <div className="px-2.5 pb-1 pt-4 text-[0.6875rem] font-semibold uppercase tracking-wider text-sidebar-muted md:max-lg:hidden">{tr(n.section)}</div>}
                  {isRail ? (
                    <Tooltip><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side={app.language === 'he' ? 'left' : 'right'}>{tr(n.label)}</TooltipContent></Tooltip>
                  ) : link}
                </li>
              );
            })}
          </ul>
        </nav>
        {!app.demo && (
          <a href="/logout" className="relative mx-3 mb-3 hidden items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-sidebar-muted hover:text-white lg:flex">
            <LogOut className="h-4 w-4" /> {tr('Sign out')}
          </a>
        )}
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b bg-background/75 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <div className="flex min-h-(--header-h) items-center gap-2 px-3 py-2.5 sm:px-6 lg:px-8">
            <button ref={menuButton} type="button" className="btn-ghost btn-icon -ms-1 text-fg md:hidden" aria-label={tr('Open menu')}
              aria-expanded={navOpen} aria-controls="app-nav" onClick={() => setNavOpen(true)}><Menu className="h-5 w-5" /></button>
            <span className="flex min-w-0 items-center gap-2 truncate text-[0.9375rem] font-bold tracking-tight md:hidden">
              {current && <current.icon className="h-4 w-4 text-primary" />}<span className="hidden sm:inline">{tr(current?.label ?? 'Out of Minus')}</span>
            </span>
            <div className="ms-auto flex shrink-0 items-center gap-2">
              {app.demo && <span className="chip hidden sm:inline-flex">{tr('Demo data')}</span>}
              <Link to="/insights" aria-label={tr('Alerts')} className="btn-ghost btn-icon relative text-fg-muted">
                <Bell className="h-[1.15rem] w-[1.15rem]" />
                {unseen > 0 && <span className="num absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white ring-2 ring-background">{unseen}</span>}
              </Link>
              <MonthPicker />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[92rem] px-4 pb-16 pt-5 sm:px-6 md:pt-7 lg:px-8 lg:pt-8">
          <div key={pathname} className="animate-page-in">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/budget" element={<Budget />} />
              <Route path="/spend" element={<Spend />} />
              <Route path="/trends" element={<Trends />} />
              <Route path="/save" element={<Save />} />
              <Route path="/review" element={<Review />} />
              <Route path="/income" element={<Income />} />
              <Route path="/ask" element={<Ask />} />
              <Route path="/cashflow" element={<Cashflow />} />
              <Route path="/fixed" element={<Fixed />} />
              <Route path="/plan" element={<Plan />} />
              <Route path="/loans" element={<Plan />} />
              <Route path="/family" element={<Family />} />
              <Route path="/simple" element={<Simple />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/networth" element={<NetWorth />} />
              <Route path="/savings" element={<Savings />} />
              <Route path="/investments" element={<Investments />} />
              <Route path="/pension" element={<Pension />} />
              <Route path="/insurance" element={<Insurance />} />
              <Route path="/insights" element={<Insights />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/events" element={<Events />} />
              <Route path="/businesses" element={<Businesses />} />
              <Route path="/people" element={<People />} />
              <Route path="*" element={<Dashboard />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}
