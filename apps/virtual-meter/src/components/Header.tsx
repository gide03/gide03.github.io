// SPDX-License-Identifier: GPL-2.0-only
import type { Lang } from '../i18n';
import { setLang } from '../meter/sim';
import { useMeter } from '../meter/snapshot';
import { act } from '../meter/state';

const LANGS: [Lang, string, string][] = [['en', 'EN', 'English'], ['id', 'ID', 'Bahasa Indonesia']];

export function Header() {
  const { lang, t } = useMeter();
  return <header className="top wrap">
    <a className="brand" href="#main">Virtual Meter</a>
    <nav aria-label="Main"><a href="../">{t.page.navBack}</a></nav>
    <div className="lang" role="group" aria-label="Language">
      {LANGS.map(([l, short, name]) => <button key={l} type="button" aria-pressed={lang === l} aria-label={name} onClick={() => act(() => setLang(l))}>{short}</button>)}
    </div>
  </header>;
}
