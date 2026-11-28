// Bundles the startup animation for the iPhone web app into public/splash.js (no app code needed),
// and copies the Outfit font it uses for the tagline.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [join(root, 'src/web/splashRunner.ts')],
  outfile: join(root, 'public/splash.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['safari15', 'chrome100'],
  legalComments: 'none',
});
const require = createRequire(import.meta.url);
const font = require.resolve('@fontsource/outfit/files/outfit-latin-400-normal.woff2');
mkdirSync(join(root, 'public/fonts'), { recursive: true });
copyFileSync(font, join(root, 'public/fonts/outfit-400.woff2'));
console.info('✔ public/splash.js');
