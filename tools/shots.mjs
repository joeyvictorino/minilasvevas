// Takes pictures of the page in a headless browser: how the diorama is looked at while it is made.
//
//   node tools/shots.mjs [options] name=path?query [name=path?query ...]
//
//   --out <dir>      where the pictures go (default ./shots)
//   --w, --h         the window, CSS pixels (default 1280 x 800)
//   --dpr            device pixel ratio (default 1)
//   --wait <ms>      how long to let the page run before the picture (default 900)
//   --jpg            write JPEGs (smaller) instead of PNGs
//   --mobile         a phone: 390 x 844 at 3x, touch
//
// Each shot is `name=url`, the url relative to the dev server, e.g.
//   node tools/shots.mjs day="preview.html?t=12" night="preview.html?t=22"
//
// It starts its own Vite dev server on a free port. It needs Playwright with a Chromium: the one
// installed globally, or `npm i -D playwright` (it is not a dependency of the site itself).

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try {
      return require(id);
    } catch {
      // try the next place
    }
  }
  throw new Error('Playwright is not installed: npm i -D playwright && npx playwright install chromium');
}

const args = process.argv.slice(2);
const opt = { out: 'shots', w: 1280, h: 800, dpr: 1, wait: 900, jpg: false, mobile: false };
const shots = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--jpg') opt.jpg = true;
  else if (a === '--mobile') opt.mobile = true;
  else if (a.startsWith('--')) opt[a.slice(2)] = isNaN(Number(args[i + 1])) ? args[++i] : Number(args[++i]);
  else {
    const at = a.indexOf('=');
    shots.push({ name: a.slice(0, at), url: a.slice(at + 1) });
  }
}
if (shots.length === 0) {
  console.error('usage: node tools/shots.mjs [--out dir] [--w 1280 --h 800 --dpr 1 --wait 900 --jpg --mobile] name=url ...');
  process.exit(2);
}
if (opt.mobile) Object.assign(opt, { w: 390, h: 844, dpr: 3 });

const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const base = server.resolvedUrls.local[0];
const { chromium } = loadPlaywright();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const context = await browser.newContext({ viewport: { width: opt.w, height: opt.h }, deviceScaleFactor: opt.dpr, hasTouch: opt.mobile, isMobile: opt.mobile });
mkdirSync(opt.out, { recursive: true });
let failed = false;
for (const shot of shots) {
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  const t0 = Date.now();
  await page.goto(new URL(shot.url, base).href, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => globalThis.__ready !== undefined, null, { timeout: 30_000 });
    await page.evaluate(() => globalThis.__ready);
    // A few frames, so the grounding picture, the shaders and the camera have settled.
    await page.waitForFunction(() => (globalThis.__frames?.() ?? 0) > 3, null, { timeout: 60_000 });
    await page.waitForTimeout(opt.wait);
  } catch (e) {
    problems.push(`did not start: ${e.message.split('\n')[0]}`);
    failed = true;
  }
  const file = resolve(opt.out, `${shot.name}.${opt.jpg ? 'jpg' : 'png'}`);
  await page.screenshot({ path: file, type: opt.jpg ? 'jpeg' : 'png', ...(opt.jpg ? { quality: 88 } : {}) });
  const frames = await page.evaluate(() => globalThis.__frames?.() ?? 0).catch(() => 0);
  console.log(`${shot.name}: ${file}  (${Date.now() - t0} ms, ${frames} frames)`);
  for (const p of problems.slice(0, 12)) console.log(`   ${p.slice(0, 600)}`);
  if (problems.some((p) => /error/i.test(p))) failed = true;
  await page.close();
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
