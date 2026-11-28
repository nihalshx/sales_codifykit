// Generates the iOS launch images (apple-touch-startup-image): the startup animation's first frame
// for every current iPhone size, so tapping the Home Screen icon shows the logo instantly.
// Run after `pnpm build:splash`:  node scripts/startup-images.cjs   (needs Playwright + ffmpeg)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PUB = path.join(__dirname, '..', 'public');
// [css width, css height, pixel ratio, status bar height (pt)]
const DEVICES = [
  [440, 956, 3, 62],
  [430, 932, 3, 59],
  [402, 874, 3, 62],
  [393, 852, 3, 59],
  [428, 926, 3, 47],
  [390, 844, 3, 47],
  [375, 812, 3, 44],
  [414, 896, 3, 44],
  [414, 896, 2, 48],
  [414, 736, 3, 20],
  [375, 667, 2, 20],
  [320, 568, 2, 20],
];

(async () => {
  const out = path.join(PUB, 'startup');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const links = [];
  for (const [w, h, dpr, sb] of DEVICES) {
    const page = await browser.newPage({ viewport: { width: w, height: h - sb }, deviceScaleFactor: dpr });
    await page.route('**/m/**', (r) => {
      const u = new URL(r.request().url());
      const f = path.join(PUB, u.pathname.replace(/^\/m\//, ''));
      return fs.existsSync(f) && fs.statSync(f).isFile()
        ? r.fulfill({ path: f })
        : r.fulfill({ path: path.join(PUB, 'index.html'), contentType: 'text/html' });
    });
    await page.clock.install({ time: 0 });
    await page.goto('http://local.test/m/');
    const tmp = path.join(out, 'tmp.png');
    await page.screenshot({ path: tmp });
    const name = `apple-splash-${w * dpr}-${h * dpr}.png`;
    // the web view starts below the status bar; the launch image covers the whole screen
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      tmp,
      '-vf',
      `pad=${w * dpr}:${h * dpr}:0:${sb * dpr}:white`,
      path.join(out, name),
    ]);
    fs.rmSync(tmp);
    await page.close();
    links.push(
      `    <link rel="apple-touch-startup-image" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="/m/startup/${name}" />`,
    );
  }
  await browser.close();
  const html = path.join(PUB, 'index.html');
  const src = fs
    .readFileSync(html, 'utf8')
    .replace(/ *<!--STARTUP-IMAGES-->[\s\S]*?<!--\/STARTUP-IMAGES-->\n| {4}<!--STARTUP-IMAGES-->\n/, '');
  fs.writeFileSync(
    html,
    src.replace(
      '    <title>',
      `    <!--STARTUP-IMAGES-->\n${links.join('\n')}\n    <!--/STARTUP-IMAGES-->\n    <title>`,
    ),
  );
  console.info(`✔ ${DEVICES.length} launch images`);
})();
