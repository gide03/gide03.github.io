import { cp } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appConfig } from '../../scripts/vite.app.mjs';

const here = dirname(fileURLToPath(import.meta.url));

// The page links to the C sources, so the build puts firmware/ next to it. The dev server serves it from here already.
const sources = () => {
  let out;
  return {
    name: 'firmware-sources',
    apply: 'build',
    configResolved(config) { out = config.build.outDir; },
    async closeBundle() { await cp(join(here, 'firmware'), join(out, 'firmware'), { recursive: true }); }
  };
};

export default appConfig(import.meta.url, { plugins: [sources()] });
