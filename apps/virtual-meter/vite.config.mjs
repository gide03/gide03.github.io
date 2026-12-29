import { cpSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appConfig } from '../../scripts/vite.app.mjs';

const root = dirname(fileURLToPath(import.meta.url));

// The engine is GPL-2.0 code, so the site carries its license and the complete source:
// LICENSE, a copy of the source in source/, and source.html, which lists every file of it.
// The development server serves the same three from the working files.
function shipSource() {
  const walk = (dir, name) => readdirSync(dir).sort().flatMap(f =>
    statSync(join(dir, f)).isDirectory() ? walk(join(dir, f), `${name}/${f}`) : [[`${name}/${f}`, join(dir, f)]]);
  // Every source file as [name under source/, path on disk]. engine.js and engine/build/ are build output.
  const files = () => [
    ...['LICENSE', 'MODEL.md', 'README.md', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.mjs'].map(f => [f, join(root, f)]),
    ...walk(join(root, 'engine'), 'engine').filter(([f]) => !f.startsWith('engine/build/')),
    ...walk(join(root, 'public'), 'public').filter(([f]) => f !== 'public/engine.js'),
    ...walk(join(root, 'src'), 'src'),
    // Shared build settings of the repository that this app uses.
    ['shared/scripts/vite.app.mjs', join(root, '../../scripts/vite.app.mjs')],
    ['shared/tsconfig.base.json', join(root, '../../tsconfig.base.json')]
  ];
  const page = list => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Virtual Meter | Source</title>
<style>body{font:1rem/1.6 "Helvetica Neue",Helvetica,Arial,sans-serif;max-width:50rem;margin:2rem auto;padding:0 1rem}li{font-family:ui-monospace,Consolas,monospace;font-size:.9rem}</style>
</head>
<body>
<h1>Virtual Meter: source</h1>
<p>The meter engine, <a href="engine.js">engine.js</a>, is built from <a href="source/engine/meter.c">engine/meter.c</a> and the Gurux DLMS C stack in
<code>engine/gurux/</code> with <a href="source/engine/build.sh">engine/build.sh</a>. Gurux DLMS C is copyright Gurux Ltd. The page and the engine are
licensed under GPL-2.0-only: see <a href="LICENSE">LICENSE</a>.</p>
<p>These ${list.length} files are the complete source of this site. The files in <code>shared/</code> come from the root of the repository:
<code>vite.config.mjs</code> and <code>tsconfig.json</code> look for them two folders up.</p>
<p><a href="./">Back to the meter</a></p>
<ul>
${list.map(([f]) => `<li><a href="source/${encodeURI(f)}">${f}</a></li>`).join('\n')}
</ul>
</body>
</html>
`;
  let out, building;
  return {
    name:'ship-source',
    configResolved(config) { out = config.build.outDir; building = config.command === 'build'; },
    closeBundle() {
      if (!building) return;
      const list = files();
      cpSync(join(root, 'LICENSE'), join(out, 'LICENSE'));
      for (const [f, from] of list) cpSync(from, join(out, 'source', f));
      writeFileSync(join(out, 'source.html'), page(list));
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURI(new URL(req.url, 'http://localhost').pathname.slice(1));
        const send = (type, body) => { res.setHeader('Content-Type', type); res.end(body); };
        if (path === 'source.html') return send('text/html; charset=utf-8', page(files()));
        const file = path === 'LICENSE' ? join(root, 'LICENSE') : path.startsWith('source/') && files().find(([f]) => 'source/' + f === path)?.[1];
        if (file) return send('text/plain; charset=utf-8', readFileSync(file));
        next();
      });
    }
  };
}

export default appConfig(import.meta.url, { plugins:[shipSource()] });
