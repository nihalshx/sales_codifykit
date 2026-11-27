// After `vite build`: put the executive web app (Expo web export) under dist/m and
// write the Turnstile site key into the Android login helper page.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const mobile = fileURLToPath(new URL('../../mobile/dist-web/', import.meta.url));
if (existsSync(mobile)) {
  rmSync(`${dist}m`, { recursive: true, force: true });
  cpSync(mobile, `${dist}m`, { recursive: true });
  console.info('✔ copied the executive web app to dist/m');
} else {
  console.warn('! apps/mobile/dist-web not found — run `pnpm --filter @ck/mobile build:web` first');
}
const key = process.env.VITE_TURNSTILE_SITE_KEY || '1x00000000000000000000AA';
const ts = `${dist}turnstile.html`;
if (existsSync(ts)) {
  writeFileSync(
    ts,
    readFileSync(ts, 'utf8').replace(
      '<title>',
      `<meta name="ts-key" content="${key.replace(/[^\w-]/g, '')}" />\n    <title>`,
    ),
  );
}
