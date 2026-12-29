import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appConfig } from '../../scripts/vite.app.mjs';
import { posts } from './posts.plugin.mjs';

export default appConfig(import.meta.url, {
  plugins: [posts(dirname(fileURLToPath(import.meta.url)))],
  server: { port: 5176, strictPort: true }
});
