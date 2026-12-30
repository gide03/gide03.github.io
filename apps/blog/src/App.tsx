import { useEffect, useState } from 'react';
import { POSTS, type Lang, type Post } from './posts';

const DICT = {
  en: { skip: 'Skip to content', home: 'Portfolio', all: 'All posts', language: 'Language', intro: 'Notes on robots, firmware and the things I make.', read: (n: number) => `${n} min read` },
  id: { skip: 'Langsung ke isi', home: 'Portfolio', all: 'Semua tulisan', language: 'Bahasa', intro: 'Catatan tentang robot, firmware, dan hal-hal yang saya buat.', read: (n: number) => `${n} menit baca` }
};

// The address is <blog>/ for the list and <blog>/<name>/ for a post. Links are made from it, because a post's page has a <base>.
const last = location.pathname.split('/').filter(Boolean).at(-1);
const current = POSTS.find(p => p.name === last);
const BLOG = new URL(current ? (location.pathname.endsWith('/') ? '../' : './') : './', location.href.split(/[?#]/)[0]).href;

function firstLang(): Lang {
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'id') return asked;
  try { return localStorage.getItem('lang') === 'id' ? 'id' : 'en'; } catch { return 'en'; }
}

function Facts({ post, lang }: { post: Post; lang: Lang }) {
  const { meta, minutes } = post.text[lang];
  const date = new Date(meta.date + 'T00:00:00').toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return <p className="stack"><time dateTime={meta.date}>{date}</time> · {DICT[lang].read(minutes)}{meta.stack && ` · ${meta.stack}`}</p>;
}

function Reader({ post, lang }: { post: Post; lang: Lang }) {
  const { meta, html } = post.text[lang];
  return (
    <article className="post">
      <header>
        <h1>{meta.title}</h1>
        <Facts post={post} lang={lang} />
      </header>
      <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const t = DICT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${current ? current.text[lang].meta.title : 'Blog'} | Gidion`;
    try { localStorage.setItem('lang', lang); } catch { /* storage can be blocked */ }
  }, [lang]);

  return (
    <>
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>{t.skip}</button>
      <header className="top wrap">
        <a className="brand" href={new URL('../', BLOG).href}>Gidion</a>
        <nav aria-label="Main">
          <a href={new URL('../', BLOG).href}>{t.home}</a>
          {current ? <a href={BLOG}>{t.all}</a> : <a href={BLOG} aria-current="page">Blog</a>}
        </nav>
        <div className="lang" role="group" aria-label={t.language}>
          <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => setLang('en')}>EN</button>
          <button type="button" aria-pressed={lang === 'id'} aria-label="Bahasa Indonesia" onClick={() => setLang('id')}>ID</button>
        </div>
      </header>
      <main id="main" className="wrap" tabIndex={-1}>
        {current ? <Reader post={current} lang={lang} /> : (
          <div className="list">
            <h1>Blog</h1>
            <p className="sub">{t.intro}</p>
            {POSTS.map(p => (
              <article key={p.name}>
                <div><h2><a href={`${BLOG}${p.name}/`}>{p.text[lang].meta.title}</a></h2></div>
                <div><p>{p.text[lang].meta.summary}</p><Facts post={p} lang={lang} /></div>
              </article>
            ))}
          </div>
        )}
      </main>
      <footer className="foot wrap"><p>© 2026 Gidion</p></footer>
    </>
  );
}
