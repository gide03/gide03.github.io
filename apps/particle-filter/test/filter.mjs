// Runs the filter and the colour detection without a page. Usage: npm test -w particle-filter
import { wrap } from '../src/filter.ts';
import { DT, FIELD, POST_HEIGHT, POSTS, Sim } from '../src/sim.ts';
import { classify, findBlobs, FOCAL, HEIGHT, toSightings, WIDTH } from '../src/vision.ts';

let fails = 0;
const ok = (name, good, info = '') => { if (!good) fails++; console.log(good ? 'ok  ' : 'FAIL', name, info); };
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const hues = POSTS.map(p => p.hue);
const SIDE = Math.atan(WIDTH / 2 / FOCAL);

// Stands in for the camera: the posts inside the angle of view, at their true place.
function look(p) {
  return POSTS.map((m, id) => ({ id, range: Math.hypot(m.x - p.x, m.y - p.y), bearing: wrap(Math.atan2(m.y - p.y, m.x - p.x) - p.a) }))
    .filter(s => Math.abs(s.bearing) < SIDE && s.range > 1);
}
function run(sim, seconds) {
  const out = [];
  for (let i = 0; i < seconds / DT; i++) {
    const before = sim.errors.at(-1);
    if (sim.step()) sim.see(look(sim.truth));
    if (sim.errors.at(-1) !== before) out.push(sim.errors.at(-1));
  }
  return { filter: out.map(e => e.filter), odometry: out.map(e => e.odometry) };
}

const seeds = Array.from({ length: 20 }, (_, i) => i + 1);

{ // 1. From "anywhere on the field" to a good position, for every seed.
  const late = seeds.map(s => { const sim = new Sim(s); run(sim, 15); return run(sim, 45); });
  const worst = Math.max(...late.map(r => mean(r.filter))), odo = mean(late.map(r => mean(r.odometry)));
  ok('finds itself within 15 s, then mean error < 0.25 m', worst < 0.25, `worst ${worst.toFixed(3)} m`);
  ok('encoders alone are at least 4 times worse', odo > 4 * worst, `${odo.toFixed(2)} m`);
}
{ // 2. Kidnapped.
  const after = seeds.map(s => { const sim = new Sim(s); run(sim, 20); sim.kidnap(); run(sim, 20); return mean(run(sim, 10).filter); });
  const back = after.filter(e => e < 0.3).length;
  ok('finds itself again within 20 s of a kidnap', back === seeds.length, `${back} of ${seeds.length}`);
}
{ // 3. Sure of the wrong place: most particles agree on a position more than 1 m away. It must stay rare while the filter searches.
  let wrong = 0, all = 0;
  for (const s of seeds) {
    const sim = new Sim(s);
    for (let i = 0; i < 200; i++) { run(sim, 0.1); all++; if (sim.best.share >= 0.6 && sim.errors.at(-1).filter > 1) wrong++; }
  }
  ok('seldom sure of a wrong place: < 8 % of the first 20 s', wrong / all < 0.08, (100 * wrong / all).toFixed(1) + ' %');
}
{ // 4. Without the camera the error must grow: the filter has nothing to correct with.
  const sim = new Sim(3);
  run(sim, 20);
  const with_ = mean(run(sim, 5).filter);
  sim.apply({ vision: false });
  run(sim, 60);
  const without = mean(run(sim, 10).filter);
  ok('drifts when the camera is off', without > 3 * with_, `${with_.toFixed(2)} -> ${without.toFixed(2)} m`);
}
{ // 5. The ends of the sliders give numbers, and the number of particles follows.
  for (const set of [{ particles: 50, encoder: 0, camera: 0 }, { particles: 2000, encoder: 0.1, camera: 0.3 }]) {
    const sim = new Sim(5);
    sim.apply(set);
    run(sim, 30);
    ok('settings ' + JSON.stringify(set), sim.filter.n === set.particles && Object.values(sim.best).every(Number.isFinite) && Math.abs(sim.best.x) < FIELD.w, `error ${sim.errors.at(-1).filter.toFixed(2)} m`);
  }
}
{ // 6. Colour: each post is its own colour, the field and grey are none.
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  ok('each post has its own colour', POSTS.every((p, i) => classify(...rgb(p.colour), hues) === i));
  ok('grass, white and black are no post', [[60, 130, 70], [255, 255, 255], [10, 0, 0]].every(c => classify(...c, hues) === -1));
  const picture = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(120);
  const paint = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) picture.set(c, (y * WIDTH + x) * 4); };
  const tall = 40;
  paint(60, 65, 70, 70 + tall - 1, [0, 85, 255]);
  paint(0, 4, 50, 120, [255, 0, 0]);          // cut off by the edge
  const [s, ...rest] = toSightings(findBlobs(picture, hues), POST_HEIGHT);
  const depth = FOCAL * POST_HEIGHT / tall;
  ok('range and bearing from a blob; a cut-off post is left out', s?.id === 2 && !rest.length && s.bearing > 0 && Math.abs(s.range * Math.cos(s.bearing) - depth) < 1e-9 && HEIGHT === 180);
}
process.exit(fails ? 1 : 0);
