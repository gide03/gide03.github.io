import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useLang } from '../lang';
import { COMMAND, packetLife, sim, stateOf, usePaint, useTick, type Point } from '../sim';
import { useStore } from '../store';

const ROADS = 'M-20 86H660M-20 314H660M194 86V314M334 86V314M474 86V314';
const HOUSES = [[30,124,60,44],[104,124,60,64],[30,204,44,72],[88,212,72,64],[222,124,30,46],[270,124,42,38],[222,236,84,40],[362,124,84,54],[362,200,40,76],[416,214,30,62],[502,124,58,60],[576,124,44,90],[502,210,58,66],[576,232,44,44]];

function join(line: Element, a: Point, b: Point) {
  line.setAttribute('x1', String(a.x)); line.setAttribute('y1', String(a.y));
  line.setAttribute('x2', String(b.x)); line.setAttribute('y2', String(b.y));
}
/** Makes `g` hold exactly `count` elements of one kind. */
function resize(g: SVGGElement, count: number, tag: string, className?: string) {
  while (g.childElementCount < count) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (className) e.setAttribute('class', className);
    g.append(e);
  }
  while (g.childElementCount > count) g.lastElementChild!.remove();
}

/**
 * The map. React builds the poles once; after that their state, the links and the packets are
 * written straight to the SVG, because they change with the simulation and not with the visitor.
 */
export function StreetMap() {
  const { lang, t } = useLang();
  const nodes = useStore(sim.nodes);
  const map = useRef<SVGSVGElement>(null), near = useRef<SVGGElement>(null), packets = useRef<SVGGElement>(null);
  const poles = useRef<(SVGGElement | null)[]>([]), lines = useRef<(SVGGElement | null)[]>([]);
  const drawn = useRef<{ poles: string[]; near: string }>({ poles:[], near:'' });

  usePaint(scene => {
    const { views, picked, hot, alerts } = scene;
    views.forEach((v, i) => {
      const g = poles.current[i], line = lines.current[i];
      if (!i || !g || !line) return;
      const mine = alerts.filter(a => a.pole === i), s = stateOf(v);
      const dark = (s === 'lost' && v.lamp ? ' on' : '') + (v.lamp && v.burning < 65 ? ' dim' : '') + (mine.length ? ' alert' : '');
      const key = [s, dark, v.parent, hot.has(i), i === picked, lang, mine.map(a => a.kind)].join();
      if (key === drawn.current.poles[i]) return;
      drawn.current.poles[i] = key;
      g.setAttribute('class', 'pole ' + s + dark + (i === picked ? ' picked' : ''));
      g.setAttribute('aria-label', t.poleState(i, [t[s], ...mine.map(a => t.alerts[a.kind][0])].join(', ')));
      g.setAttribute('aria-pressed', String(i === picked));
      line.style.display = v.parent < 0 ? 'none' : '';
      line.setAttribute('class', hot.has(i) ? 'hot' : '');
      if (v.parent >= 0) for (const l of line.children) join(l, scene.nodes[i], scene.nodes[v.parent]);
    });
    const key = picked + ':' + scene.near.join();
    if (near.current && key !== drawn.current.near) {
      drawn.current.near = key;
      resize(near.current, scene.near.length, 'line', 'near');
      scene.near.forEach((i, n) => join(near.current!.children[n], scene.nodes[picked], scene.nodes[i]));
    }
    map.current?.style.setProperty('--n', scene.night.toFixed(3));
  });

  useTick((now, list, places) => {
    const g = packets.current;
    if (!g || !g.childElementCount && !list.length) return;
    resize(g, list.length, 'circle');
    list.forEach((p, i) => {
      const c = g.children[i], a = places[p.src], b = places[p.dst], k = (now - p.at) / packetLife(p);
      c.setAttribute('class', p.type === COMMAND ? 'packet order' : 'packet');
      c.setAttribute('r', p.type === COMMAND ? '5.5' : '3.5');
      c.setAttribute('cx', String(a.x + (b.x - a.x) * k));
      c.setAttribute('cy', String(a.y + (b.y - a.y) * k));
    });
  });

  // The poles exist once the engine has told where they stand. Paint them at once.
  useEffect(() => {
    drawn.current = { poles:[], near:'' };
    sim.redraw();
  }, [nodes]);

  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sim.pick(i); }
  };

  return <svg id="map" ref={map} viewBox="0 48 640 304" role="group" aria-label={t.map}>
    <defs>
      <radialGradient id="glow">
        <stop offset="0" stopColor="#ffd261" stopOpacity=".75" /><stop offset="1" stopColor="#ffd261" stopOpacity="0" />
      </radialGradient>
    </defs>
    <path className="road" d={ROADS} />
    {HOUSES.map(([x, y, width, height], n) => <rect className="house" key={n} x={x} y={y} width={width} height={height} rx="2" />)}
    <g id="near" ref={near} />
    <g id="lines">
      {nodes.map((_, i) => i > 0 && <g key={i} ref={e => { lines.current[i] = e; }}><line className="casing" /><line className="wire" /></g>)}
    </g>
    <g>
      {nodes.map((n, i) => i === 0
        ? <g className="gate" key={i} transform={`translate(${n.x} ${n.y})`}>
            <title>Gateway</title>
            <rect x="-13" y="-13" width="26" height="26" rx="4" /><path d="M0 9V-1M-4-3a5.5 5.5 0 0 1 8 0M-8-6a10.500 10.500 0 0 1 16 0" />
          </g>
        : <g key={i} ref={e => { poles.current[i] = e; }} transform={`translate(${n.x} ${n.y})`} role="button" tabIndex={0}
            onClick={() => sim.pick(i)} onKeyDown={e => onKey(e, i)}>
            <circle className="glow" r="46" /><circle className="hit" r="33" /><circle className="ring" r="13" />
            <circle className="dot" r="7.5" /><path className="cross" d="M-3-3L3 3M3-3L-3 3" />
            <g className="flag" transform="translate(11 -12)"><path d="M0-9L10 8H-10Z" /><path className="mark" d="M0-3V2M0 5V5.2" /></g>
          </g>)}
    </g>
    <g id="packets" ref={packets} />
  </svg>;
}
