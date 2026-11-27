import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { cssVariables } from '../../packages/shared/src/tokens';

/** Design tokens → CSS custom properties, generated from packages/shared/src/tokens.ts. */
function tokensCss(): Plugin {
  const id = 'virtual:tokens.css';
  return {
    name: 'ck-tokens',
    resolveId: (s) => (s === id ? `\0${id}` : null),
    load: (s) =>
      s === `\0${id}`
        ? `:root{${Object.entries(cssVariables())
            .map(([k, v]) => `${k}:${v}`)
            .join(';')}}`
        : null,
  };
}

const API = `http://127.0.0.1:${process.env.API_PORT ?? '8787'}`;

export default defineConfig({
  plugins: [react(), tokensCss()],
  server: {
    port: 5173,
    proxy: { '/api': { target: API, changeOrigin: false, xfwd: true } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: API, changeOrigin: false, xfwd: true } },
  },
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
});
