// Shared Vite settings for every demo in apps/. An app's vite.config.mjs calls appConfig(import.meta.url).
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';

export function appConfig(configUrl, extra = {}) {
  const root = dirname(fileURLToPath(configUrl));
  const { plugins = [], ...rest } = extra;
  return {
    root,
    base: './',   // relative links, so the app works under any path: /virtual-meter/ and so on
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), ...plugins],
    build: { outDir: resolve(root, '../../dist', basename(root)), emptyOutDir: true, target: 'es2022' },
    ...rest
  };
}
