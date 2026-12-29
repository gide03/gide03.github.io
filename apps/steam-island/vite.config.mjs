import { appConfig } from '../../scripts/vite.app.mjs';

export default appConfig(import.meta.url, { server: { port: 5176, strictPort: true } });
