// Builds the whole site into dist/: the static portfolio page at the root, and each app in apps/ in a folder of its name.
// Run: npm run build. To build some apps only: npm run build -- virtual-gimbal
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const all = readdirSync(join(root, 'apps')).filter(a => existsSync(join(root, 'apps', a, 'vite.config.mjs')));
const apps = process.argv.length > 2 ? process.argv.slice(2) : all;
const unknown = apps.filter(a => !all.includes(a));
if (unknown.length) { console.error('No such app: ' + unknown.join(', ')); process.exit(1); }

if (apps === all) rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
const page = /\.(html|css|js|svg|png|webp)$/;
for (const f of readdirSync(root)) if ((page.test(f) || f === '.nojekyll') && f !== 'bs-config.js') cpSync(join(root, f), join(dist, f));
for (const a of apps) execSync('npm run build -w ' + a, { cwd: root, stdio: 'inherit' });
console.log('Built into dist/: the portfolio page and ' + apps.join(', '));
