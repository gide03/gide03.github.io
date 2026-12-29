import { cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appConfig } from '../../scripts/vite.app.mjs';

const root = dirname(fileURLToPath(import.meta.url));

// The page links to the C sources. The dev server serves them from the app folder; a build copies them.
const sources = {
  name: 'copy-c-sources',
  apply: 'build',
  writeBundle(options) {
    for (const dir of ['firmware', 'sim']) cpSync(join(root, dir), join(options.dir, dir), { recursive: true });
  }
};

// Motion sensors need HTTPS. `npm run dev:phone -w virtual-gimbal` serves the app on the LAN with a self-signed certificate.
const phone = process.env.GIMBAL_HTTPS === '1';
const ssl = phone ? [(await import('@vitejs/plugin-basic-ssl')).default()] : [];

export default appConfig(import.meta.url, {
  plugins: [sources, ...ssl],
  server: { port: 5175, strictPort: true, host: phone }
});
