// Turns posts/<name>/en.md and id.md into modules, and gives each post its own page: blog/<name>/.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Marked } from 'marked';

const NEEDED = ['title', 'date', 'summary'];
const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The lines "key: value" between two lines "---", and the text below them. */
function split(text, file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: must start with title, date and summary between two lines of ---`);
  const meta = Object.fromEntries(m[1].split(/\r?\n/).filter(l => l.includes(':')).map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  for (const k of NEEDED) if (!meta[k]) throw new Error(`${file}: "${k}" is missing`);
  return { meta, body: m[2] };
}

export function posts(root) {
  const dir = join(root, 'posts');
  let dev = false, outDir = '';
  return {
    name: 'posts',
    enforce: 'pre',
    configResolved(c) { dev = c.command === 'serve'; outDir = c.build.outDir; },

    // A picture that is added or removed changes the text that names it: read that text again.
    configureServer(server) {
      const again = file => {
        const here = dirname(file);
        if (dirname(here) !== dir || file.endsWith('.md')) return;
        for (const lang of ['en', 'id']) {
          for (const m of server.moduleGraph.getModulesByFile(join(here, lang + '.md').replaceAll('\\', '/')) ?? []) server.moduleGraph.invalidateModule(m);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', again).on('unlink', again);
    },

    transform(text, id) {
      if (!id.endsWith('.md')) return;
      const { meta, body } = split(text, id), here = dirname(id), imports = [];

      // A picture stands next to the text. One that is not there yet is a marked gap while you write, and is left out of a build.
      const figure = ({ href, text: caption }) => {
        const below = caption ? `<figcaption>${escape(caption)}</figcaption>` : '';
        if (/^https?:/.test(href)) return `<figure><img src="${escape(href)}" alt="${escape(caption)}" loading="lazy">${below}</figure>`;
        if (!existsSync(join(here, href))) {
          if (!dev) { this.warn(`${basename(here)}/${basename(id)}: picture ${href} is not there yet, so it is left out`); return ''; }
          return `<figure class="gap"><div>posts/${escape(basename(here))}/${escape(href)}</div>${below}</figure>`;
        }
        const add = file => { imports.push(`import p${imports.length} from ${JSON.stringify('./' + file)};`); return `%%${imports.length - 1}%%`; };
        if (href.endsWith('.mp4')) {      // the picture with the same name shows until it plays
          const still = href.replace(/mp4$/, 'jpg'), poster = existsSync(join(here, still)) ? ` poster="${add(still)}"` : '';
          return `<figure><video src="${add(href)}"${poster} aria-label="${escape(caption)}" controls playsinline preload="none"></video>${below}</figure>`;
        }
        return `<figure><img src="${add(href)}" alt="${escape(caption)}" loading="lazy">${below}</figure>`;
      };
      const marked = new Marked({
        renderer: {
          // A paragraph of pictures only: one figure, or a row of them.
          paragraph({ tokens }) {
            const rest = tokens.filter(t => t.type !== 'image' && t.raw.trim());
            if (rest.length || !tokens.some(t => t.type === 'image')) return false;
            const pictures = tokens.filter(t => t.type === 'image'), all = pictures.map(figure).filter(Boolean);
            const shape = ['tall', 'wide'].find(s => pictures.every(t => t.href.includes(`-${s}.`)));
            return all.length > 1 ? `<div class="gallery${shape ? ' ' + shape : ''}">${all.join('')}</div>` : all.join('');
          }
        }
      });
      const html = JSON.stringify(marked.parse(body)).replace(/%%(\d+)%%/g, '" + p$1 + "');
      const minutes = Math.max(1, Math.round(body.split(/\s+/).length / 200));
      return {
        code: `${imports.join('\n')}\nexport default { meta: ${JSON.stringify(meta)}, minutes: ${minutes}, html: ${html} };`,
        moduleType: 'js', map: null
      };
    },

    // Same page, own address, title and summary: a shared link then shows the post.
    writeBundle() {
      const page = readFileSync(join(outDir, 'index.html'), 'utf8');
      for (const name of readdirSync(dir)) {
        const file = join(dir, name, 'en.md');
        if (name.startsWith('_') || !existsSync(file)) continue;
        const { meta } = split(readFileSync(file, 'utf8'), file), title = escape(meta.title), summary = escape(meta.summary);
        mkdirSync(join(outDir, name), { recursive: true });
        writeFileSync(join(outDir, name, 'index.html'), page
          .replace('<meta charset="utf-8">', () => '<meta charset="utf-8">\n<base href="../">')
          .replace(/<title>.*?<\/title>/, () => `<title>${title} | Gidion</title>`)
          .replace(/(<meta name="description" content=")[^"]*/, (_, a) => a + summary)
          .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + title)
          .replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + summary)
          .replace('content="website"', 'content="article"'));
      }
    }
  };
}
