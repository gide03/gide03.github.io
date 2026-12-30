// The parts of the page that only change with the language.
import { useLang } from '../lang';

export function Header() {
  const { lang, t, setLang } = useLang();
  return <header className="top wrap">
    <a className="brand" href="#main">Virtual Street Lights</a>
    <nav aria-label="Main"><a href="../">{t.navBack}</a></nav>
    <div className="lang" role="group" aria-label={t.language}>
      <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => setLang('en')}>EN</button>
      <button type="button" aria-pressed={lang === 'id'} aria-label="Bahasa Indonesia" onClick={() => setLang('id')}>ID</button>
    </div>
  </header>;
}

export function Legend() {
  const { t } = useLang();
  return <ul className="legend">
    <li className="l-route">{t.lgRoute}</li>
    <li className="l-on">{t.lgOn}</li>
    <li className="l-off">{t.lgOff}</li>
    <li className="l-lost">{t.lgLost}</li>
    <li className="l-dead">{t.lgDead}</li>
    <li className="l-command">{t.lgCommand}</li>
    <li className="l-alert">{t.lgAlert}</li>
  </ul>;
}

export function HowItWorks() {
  const { t } = useLang();
  return <section>
    <h2>{t.howH}</h2>
    <dl>
      {t.how.flatMap(([title, text], n) => [<dt key={'t' + n}>{title}</dt>, <dd key={'d' + n}>{text}</dd>])}
    </dl>
    <p className="note">{t.honest}</p>
  </section>;
}

export function Footer() {
  const { t } = useLang();
  return <footer className="wrap">
    <p className="note">
      © 2026 Gidion · <a href="firmware/mesh.c">{t.srcMesh}</a> · <a href="firmware/node.c">{t.srcNode}</a> · <a href="firmware/gateway.c">{t.srcGateway}</a>
    </p>
  </footer>;
}
