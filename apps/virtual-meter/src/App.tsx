// SPDX-License-Identifier: GPL-2.0-only
import type { KeyboardEvent } from 'react';
import { ClientTab } from './components/ClientTab';
import { Header } from './components/Header';
import { MeterRig } from './components/MeterRig';
import { SetupTab } from './components/SetupTab';
import { setTab } from './meter/client';
import { useMeter } from './meter/snapshot';
import { act, type TabName } from './meter/state';

const TABS: TabName[] = ['Client', 'Setup'];

function Tabs() {
  const { tab, t } = useMeter();
  const onKey = (e: KeyboardEvent, n: TabName) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const o = n === 'Client' ? 'Setup' : 'Client';
    act(() => setTab(o));
    document.getElementById('tab' + o)?.focus();
  };
  return <div className="tabs" role="tablist">
    {TABS.map(n => <button key={n} type="button" role="tab" id={'tab' + n} aria-controls={'pane' + n} aria-selected={tab === n} tabIndex={tab === n ? 0 : -1}
      onClick={() => act(() => setTab(n))} onKeyDown={e => onKey(e, n)}>{n === 'Client' ? t.page.tabClient : t.page.tabSetup}</button>)}
  </div>;
}

export function App() {
  const { t } = useMeter(), p = t.page;
  return <>
    <a className="skip" href="#main">{p.skip}</a>
    <Header />
    <main id="main">
      <section className="hero wrap">
        <div className="intro">
          <h1>{p.h1}</h1>
          <p className="lead">{p.lead}</p>
          <p className="actions"><a className="btn" href="#lab">{p.labH}</a></p>
          <p className="hint">{p.hint}</p>
        </div>
        <MeterRig />
      </section>
      <section id="lab" className="wrap">
        <h2>{p.labH}</h2>
        <p className="sub">{p.labP}</p>
        <div className="bench">
          <Tabs />
          <ClientTab />
          <SetupTab />
        </div>
        <p className="note">{p.wireNote}</p>
      </section>
    </main>
    <footer className="wrap"><p className="note">© 2026 Gidion · <span>{p.foot}</span> <a href="source.html">{p.footSrc}</a> · <a href="LICENSE">{p.footLic}</a></p></footer>
  </>;
}
