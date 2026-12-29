import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { DICT, type Dict, type Lang } from './i18n';

interface Language { lang: Lang; t: Dict; setLang(lang: Lang): void }
const LangContext = createContext<Language>({ lang:'en', t:DICT.en, setLang() {} });

function firstLang(): Lang {
  let saved: string | null = null;
  try { saved = localStorage.getItem('lang'); } catch { /* storage can be blocked */ }
  if (new URLSearchParams(location.search).get('lang') === 'id') saved = 'id';
  return saved === 'id' ? 'id' : 'en';
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState(firstLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('lang', lang); } catch { /* storage can be blocked */ }
  }, [lang]);
  return <LangContext value={{ lang, t:DICT[lang], setLang }}>{children}</LangContext>;
}

export const useLang = () => use(LangContext);
