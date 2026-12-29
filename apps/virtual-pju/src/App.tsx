import { useEffect } from 'react';
import { Alerts } from './components/Alerts';
import { Controls } from './components/Controls';
import { Detail } from './components/Detail';
import { Frames } from './components/Frames';
import { Footer, Header, HowItWorks, Legend } from './components/Page';
import { StreetMap } from './components/StreetMap';
import { useLang } from './lang';
import { sim } from './sim';

export function App() {
  const { lang, t } = useLang();
  useEffect(() => {
    sim.start();
    return () => sim.stop();
  }, []);
  // The painters write text too. They are registered by the children, whose effects run first.
  useEffect(() => sim.redraw(), [lang]);

  return <>
    <a className="skip" href="#main">{t.skip}</a>
    <Header />
    <main id="main" className="wrap">
      <h1>{t.h1}</h1>
      <p className="lead">{t.lead}</p>
      <div className="stage">
        <div className="view">
          <StreetMap />
          <Controls />
          <Legend />
          <Alerts />
        </div>
        <Detail />
      </div>
      <Frames />
      <HowItWorks />
    </main>
    <Footer />
  </>;
}
