// Generates the app icons: the white Codifykit mark on the brand blue gradient.
// Run from apps/mobile: node scripts/make-icons.cjs   (uses the preinstalled Playwright Chromium)
// Colours are the New style tokens: blueTop #4A57FF → blue #2E3CFF → blueDeep #2430D9.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MARK = fs
  .readFileSync(path.join(ROOT, '../../design/assets/codifykit-icon-white.svg'), 'utf8')
  .replace(/width="512" height="512"/, 'width="100%" height="100%"');
const BLUE = 'linear-gradient(160deg, #4A57FF 0%, #2E3CFF 55%, #2430D9 100%)';

// [file, size px, mark size as a share of the icon, background, corner radius px]
const ICONS = [
  ['assets/icon.png', 1024, 0.56, BLUE, 0], // legacy Android / store icon (system adds the mask)
  ['assets/adaptive-icon.png', 1024, 0.44, 'transparent', 0], // Android adaptive foreground: inside the 66% safe zone
  ['assets/adaptive-icon-bg.png', 1024, 0, BLUE, 0], // Android adaptive background
  ['assets/favicon.png', 48, 0.6, BLUE, 11],
  ['assets/apple-touch-icon.png', 180, 0.56, BLUE, 0], // iPhone rounds the corners itself; must be opaque
  ['assets/pwa-192.png', 192, 0.56, BLUE, 0],
  ['assets/pwa-512.png', 512, 0.5, BLUE, 0], // "maskable": the mark stays inside the 80% safe circle
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size, share, bg, radius] of ICONS) {
    const mark = Math.round(size * share);
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">
      <div style="width:${size}px;height:${size}px;background:${bg};border-radius:${radius}px;
        display:flex;align-items:center;justify-content:center">
        ${mark ? `<div style="width:${mark}px;height:${mark}px">${MARK}</div>` : ''}
      </div></body></html>`);
    await page.screenshot({ path: path.join(ROOT, file), omitBackground: true });
  }
  await browser.close();
  // the iPhone web app serves its own copies
  for (const f of ['apple-touch-icon.png', 'favicon.png', 'pwa-192.png', 'pwa-512.png']) {
    fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(ROOT, 'public', f));
  }
  console.info(`✔ ${ICONS.length} icons`);
})();
