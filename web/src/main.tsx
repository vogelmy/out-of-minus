import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { TooltipProvider } from '@/components/kit/tooltip';
import { api, type Settings } from './api';
import { setApp } from './household';
import { MonthProvider } from './state';
import App from './App';
import './index.css';

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 5 * 60_000 } } });
const root = document.getElementById('root')!;

// language and month start decide how everything is drawn, so they come first
api.get<Settings>('/settings').then(s => {
  setApp(s);
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <MonthProvider>
          <BrowserRouter>
            <MotionConfig reducedMotion="user">
              <TooltipProvider delayDuration={250}>
                <App />
              </TooltipProvider>
            </MotionConfig>
          </BrowserRouter>
        </MonthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}).catch((e: Error) => { root.textContent = `Could not start: ${e.message}. Is the app still running in the terminal?`; });
