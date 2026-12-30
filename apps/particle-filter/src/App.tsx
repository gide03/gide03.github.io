import { useEffect, useState } from 'react';
import { Demo } from './Demo';
import { firstLang, TEXT, type Lang } from './text';

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${t.title} | Gidion`;
    try { localStorage.setItem('lang', lang); } catch { /* storage can be blocked */ }
  }, [lang, t]);

  return (
    <>
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>{t.skip}</button>
      <header className="top wrap">
        <a className="brand" href="../">Gidion</a>
        <nav aria-label="Main">
          <a href="../">{t.home}</a>
          <a href="../blog/soccer-robots/">{t.story}</a>
        </nav>
        <div className="lang" role="group" aria-label={t.language}>
          <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => setLang('en')}>EN</button>
          <button type="button" aria-pressed={lang === 'id'} aria-label="Bahasa Indonesia" onClick={() => setLang('id')}>ID</button>
        </div>
      </header>
      <main id="main" className="wrap" tabIndex={-1}>
        <div className="text">
          <h1>{t.title}</h1>
          {t.intro}
        </div>
        <Demo lang={lang} />
        <div className="text">{t.body}</div>
      </main>
      <footer className="foot wrap"><p>© 2026 Gidion</p></footer>
    </>
  );
}
