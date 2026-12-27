import type { Settings } from './api';

/** The household's settings, loaded once before the first screen is drawn (main.tsx). Saving them reloads the page. */
export let app = { monthStartDay: 1, language: 'en', demo: false, chat: false, householdName: '' } as Settings;
export function setApp(s: Settings) {
  app = s;
  document.documentElement.lang = s.language;
  document.documentElement.dir = s.language === 'he' ? 'rtl' : 'ltr';
  document.title = s.language === 'he' ? 'יוצאים מהמינוס' : 'Out of Minus';
}
