import { createContext, useContext, useState, type ReactNode } from 'react';
import { currentMonth } from './format';

const Ctx = createContext<{ month: string; setMonth: (m: string) => void }>({ month: '', setMonth: () => {} });

/** The month every page is showing; the header's month picker changes it. */
export function MonthProvider({ children }: { children: ReactNode }) {
  const [month, setMonth] = useState(currentMonth);
  return <Ctx.Provider value={{ month, setMonth }}>{children}</Ctx.Provider>;
}
export const useMonth = () => useContext(Ctx);
